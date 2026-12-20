#pragma version ==0.4.3
# Local test token. Each deployment issues a fixed supply to its test owner.
from ethereum.ercs import IERC20
implements: IERC20

name: public(constant(String[19])) = "AgentFi Test USDC"
symbol: public(constant(String[4])) = "USDC"
decimals: public(constant(uint8)) = 6
totalSupply: public(constant(uint256)) = 1_000_000_000
balanceOf: public(HashMap[address, uint256])
allowance: public(HashMap[address, HashMap[address, uint256]])

@deploy
def __init__(holder: address):
    assert holder != empty(address)
    self.balanceOf[holder] = totalSupply
    log IERC20.Transfer(sender=empty(address), receiver=holder, value=totalSupply)

@external
def approve(spender: address, amount: uint256) -> bool:
    self.allowance[msg.sender][spender] = amount
    log IERC20.Approval(owner=msg.sender, spender=spender, value=amount)
    return True

@internal
def _move(sender: address, recipient: address, amount: uint256):
    assert recipient != empty(address)
    assert self.balanceOf[sender] >= amount, "insufficient USDC"
    self.balanceOf[sender] -= amount
    self.balanceOf[recipient] += amount
    log IERC20.Transfer(sender=sender, receiver=recipient, value=amount)

@external
def transfer(to: address, amount: uint256) -> bool:
    self._move(msg.sender, to, amount)
    return True

@external
def transferFrom(sender: address, to: address, amount: uint256) -> bool:
    assert self.allowance[sender][msg.sender] >= amount, "approval required"
    self.allowance[sender][msg.sender] -= amount
    self._move(sender, to, amount)
    return True
