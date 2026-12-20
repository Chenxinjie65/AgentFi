import boa
import pytest


@pytest.fixture
def vault():
    with boa.env.anchor():
        b, c, d, e = [boa.env.generate_address() for _ in range(4)]
        token = boa.load("contracts/MockUSDC.vy", boa.env.eoa)
        v = boa.load("contracts/AgentFi.vy", token.address, boa.env.eoa,b,c,d,e)
        token.approve(v.address,100)
        v.deposit(100)
        for agent, dest, budget, cap, daily in [(b,d,60,20,30),(c,e,30,10,20)]:
            v.configure(agent, cap, daily)
            v.set_allowed(agent, dest, True)
            v.allocate(agent, budget)
        yield v,b,c,d,e


def state(v,b,c,d,e):
    agents = [v.agent_status(x) for x in (b,c)]
    assert sum(x[1] for x in agents) == v.total_reserved()
    assert v.available() + v.total_reserved() == boa.env.lookup_contract(v.token()).balanceOf(v.address)
    return (agents, v.available(), [boa.env.lookup_contract(v.token()).balanceOf(x) for x in (d,e)],
            [v.allowed(x,y) for x in (b,c) for y in (d,e)])


@pytest.mark.parametrize("role,method,args,reason", [
    ("a","allocate",("b",11),"insufficient available"),
    ("a","withdraw",(11,),"insufficient available"),
    ("a","reclaim",("b",61),"budget exceeded"),
    ("b","allocate",("b",1),"owner only"),
    ("b","set_allowed",("b","e",True),"owner only"),
    ("b","withdraw",(1,),"owner only"),
    ("b","configure",("b",1,2),"owner only"),
    ("b","set_enabled",("c",False),"owner only"),
    ("b","reclaim",("c",1),"owner only"),
    ("b","spend",("e",5),"recipient denied"),
    ("b","spend",("d",21),"single limit"),
    ("b","spend",("d",0),"zero amount"),
    ("e","spend",("d",1),"unknown agent"),
    ("a","configure",("b",3,2),"invalid limits"),
])
def test_refusal(vault, role, method, args, reason):
    v,*addresses = vault
    ids = dict(zip("abcde",[v.owner(),*addresses]))
    before = state(*vault)
    with boa.env.prank(ids[role]), boa.reverts(reason):
        getattr(v,method)(*(ids.get(x,x) for x in args))
    assert state(*vault) == before


def test_exact(vault):
    v,b,c,d,e = vault
    v.withdraw(10)
    assert v.available() == 0
    boa.env.lookup_contract(v.token()).approve(v.address,10)
    v.deposit(10)
    v.allocate(b,10)
    assert v.available() == 0
    with boa.env.prank(c):
        v.spend(e,5)
    assert v.agent_status(b)[4] == 0
    assert boa.env.lookup_contract(v.token()).balanceOf(e) == 5
    state(*vault)


def test_day(vault):
    v,b,c,d,e = vault
    with boa.env.prank(b):
        v.spend(d,20)
        v.spend(d,10)
        before = state(*vault)
        with boa.reverts("daily limit"):
            v.spend(d,1)
        assert state(*vault) == before
        boa.env.time_travel(seconds=86400)
        assert v.agent_status(b)[1:] == (30,20,30,0,30)
        v.spend(d,1)
    assert boa.env.lookup_contract(v.token()).balanceOf(d) == 31
    state(*vault)


def test_controls(vault):
    v,b,c,d,e = vault
    with boa.env.prank(b):
        v.spend(d,10)
    v.set_enabled(b,False)
    v.configure(b,20,30)
    v.allocate(b,10)
    with boa.env.prank(b), boa.reverts("agent paused"):
        v.spend(d,1)
    v.reclaim(b,56)
    v.set_enabled(b,True)
    assert v.agent_status(b) == (True,4,20,30,10,20)
    with boa.env.prank(b), boa.reverts("budget exceeded"):
        v.spend(d,5)
    v.configure(b,5,5)
    assert v.agent_status(b)[5] == 0
    with boa.env.prank(b), boa.reverts("daily limit"):
        v.spend(d,1)
    boa.env.time_travel(seconds=86400)
    assert v.agent_status(b)[5] == 5
    state(*vault)


def test_deposit_and_withdraw(vault):
    v,b,c,d,e = vault
    token = boa.env.lookup_contract(v.token())
    assert token.decimals() == 6
    assert token.allowance(v.owner(),v.address) == 0
    before = state(*vault)
    with boa.reverts("approval required"):
        v.deposit(1)
    with boa.env.prank(b), boa.reverts("owner only"):
        v.deposit(1)
    assert before == state(*vault)
    start = token.balanceOf(v.owner())
    token.approve(v.address,1234567)
    v.deposit(1234567)
    assert token.balanceOf(v.owner()) == start-1234567
    v.withdraw(1234567)
    assert token.balanceOf(v.owner()) == start
    assert before == state(*vault)


def test_rejected_transfer(vault):
    _,b,c,d,e = vault
    token = boa.loads("""
@external
@view
def balanceOf(holder: address) -> uint256:
    return 10
@external
def transfer(to: address, amount: uint256) -> bool:
    return False
""")
    v = boa.load("contracts/AgentFi.vy", token.address, boa.env.eoa,b,c,d,e)
    v.allocate(b,5)
    before = state(v,b,c,d,e)
    with boa.env.prank(b), boa.reverts("transfer failed"):
        v.spend(d,1)
    with boa.reverts("transfer failed"):
        v.withdraw(1)
    assert before == state(v,b,c,d,e)
