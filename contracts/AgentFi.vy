#pragma version ==0.4.3

struct Policy:
    enabled: bool
    remaining: uint256
    per_tx: uint256
    daily_limit: uint256
    day_id: uint256
    spent: uint256

event Paid:
    agent: indexed(address)
    recipient: indexed(address)
    amount: uint256
    day_id: uint256

event Budget:
    agent: indexed(address)
    added: bool
    amount: uint256

event Configured:
    agent: indexed(address)
    per_tx: uint256
    daily_limit: uint256

event Permission:
    agent: indexed(address)
    recipient: indexed(address)
    permitted: bool

event Status:
    agent: indexed(address)
    enabled: bool

event Funding:
    deposited: bool
    amount: uint256

owner: public(immutable(address))
total_reserved: public(uint256)
agents: HashMap[address, Policy]
allowed: public(HashMap[address, HashMap[address, bool]])

@deploy
def __init__():
    owner = msg.sender

@internal
@view
def _admin(agent: address):
    assert msg.sender == owner, "owner only"
    assert self.agents[agent].per_tx > 0, "unknown agent"

@external
@payable
def deposit():
    assert msg.sender == owner, "owner only"
    assert msg.value > 0, "zero amount"
    log Funding(deposited=True, amount=msg.value)

@external
@view
def available() -> uint256:
    return self.balance - self.total_reserved

@external
def configure(agent: address, per_tx: uint256, daily_limit: uint256):
    assert msg.sender == owner, "owner only"
    assert agent != empty(address) and agent != self and agent != owner, "invalid agent"
    assert per_tx > 0 and daily_limit >= per_tx, "invalid limits"
    if self.agents[agent].per_tx == 0:
        self.agents[agent].enabled = True
    self.agents[agent].per_tx = per_tx
    self.agents[agent].daily_limit = daily_limit
    log Configured(agent=agent, per_tx=per_tx, daily_limit=daily_limit)

@external
def set_enabled(agent: address, enabled: bool):
    self._admin(agent)
    self.agents[agent].enabled = enabled
    log Status(agent=agent, enabled=enabled)

@external
def set_allowed(agent: address, recipient: address, permitted: bool):
    self._admin(agent)
    assert recipient != empty(address) and recipient != self, "invalid recipient"
    self.allowed[agent][recipient] = permitted
    log Permission(agent=agent, recipient=recipient, permitted=permitted)

@external
def allocate(agent: address, amount: uint256):
    self._admin(agent)
    assert amount > 0, "zero amount"
    assert amount <= self.balance - self.total_reserved, "insufficient available"
    self.total_reserved += amount
    self.agents[agent].remaining += amount
    log Budget(agent=agent, added=True, amount=amount)

@external
def reclaim(agent: address, amount: uint256):
    self._admin(agent)
    assert amount > 0, "zero amount"
    assert amount <= self.agents[agent].remaining, "budget exceeded"
    self.total_reserved -= amount
    self.agents[agent].remaining -= amount
    log Budget(agent=agent, added=False, amount=amount)

@internal
@view
def _today(p: Policy) -> uint256:
    if p.day_id == block.timestamp // 86400:
        return p.spent
    return 0

@external
@view
def agent_status(agent: address) -> (bool, uint256, uint256, uint256, uint256, uint256):
    p: Policy = self.agents[agent]
    spent: uint256 = self._today(p)
    return p.enabled, p.remaining, p.per_tx, p.daily_limit, spent, max(spent, p.daily_limit) - spent

@external
@nonreentrant
def spend(recipient: address, amount: uint256):
    p: Policy = self.agents[msg.sender]
    assert p.per_tx > 0, "unknown agent"
    assert p.enabled, "agent paused"
    assert amount > 0, "zero amount"
    assert self.allowed[msg.sender][recipient], "recipient denied"
    assert amount <= p.per_tx, "single limit"
    assert amount <= p.remaining, "budget exceeded"
    spent: uint256 = self._today(p)
    assert spent < p.daily_limit and amount <= p.daily_limit - spent, "daily limit"
    day: uint256 = block.timestamp // 86400
    self.agents[msg.sender].day_id = day
    self.agents[msg.sender].spent = spent + amount
    self.agents[msg.sender].remaining -= amount
    self.total_reserved -= amount
    raw_call(recipient, b"", value=amount)
    log Paid(agent=msg.sender, recipient=recipient, amount=amount, day_id=day)

@external
@nonreentrant
def withdraw(amount: uint256):
    assert msg.sender == owner, "owner only"
    assert amount > 0, "zero amount"
    assert amount <= self.balance - self.total_reserved, "insufficient available"
    raw_call(owner, b"", value=amount)
    log Funding(deposited=False, amount=amount)
