# Algorithms & Financial Math

This document explains the core computer science and financial concepts implemented in SplitSmart in clear, viva-ready language.

## 1. Integer Minor-Unit Arithmetic (Avoiding Floating-Point Bugs)

### The Problem
In JavaScript/IEEE-754 floating-point math, `0.1 + 0.2 === 0.30000000000000004`. Over many shared bills, decimal rounding errors cause ledgers to drift by a few paise, breaking balance invariants.

### SplitSmart's Solution
Every amount is stored and calculated in **integer paise** (`1 INR = 100 paise`). For example, `₹2,400` is stored as `240000` paise.

When splitting an integer total `T` across weights `w_1, w_2, ..., w_n` with total weight `W`:
1. Each participant receives `floor((T * w_i) / W)`.
2. The leftover remainder `R = T - sum(base_shares)` is strictly between `0` and `n - 1`.
3. `R` individual paise are distributed deterministically (`+1` paisa each) in participant order to participants with `w_i > 0`.

**Invariant Guaranteed:** `sum(owed_paise) === total_paise` and `sum(net_balances) === 0` at all times.

## 2. Graph-Based Debt Representation & Greedy Simplification

### Concept
A group's debts can be modeled as a directed weighted graph where each member is a **node** and an IOU is a **directed edge**. However, we do not need to track pairwise edges indefinitely — only each member's **net balance**:

`net_balance(u) = total_paid(u) - total_owed(u)`

- If `net_balance(u) > 0`, member `u` is a **creditor** (owed money).
- If `net_balance(u) < 0`, member `u` is a **debtor** (owes money).
- Because every expense has `sum(paid) === sum(owed)`, the sum of all net balances across the group is always `0`.

### Greedy Algorithm (`simplifyDebtsGreedy`)
1. Partition members into `debtors` (`net < 0`, sorted descending by debt magnitude) and `creditors` (`net > 0`, sorted descending by credit magnitude).
2. Repeatedly take the current largest debtor `d` and largest creditor `c`:
   - Transfer `amount = min(debt(d), credit(c))` from `d` to `c`.
   - Subtract `amount` from both `debt(d)` and `credit(c)`.
   - Advance pointer(s) whose remaining balance hits `0`.
3. Stop when all balances reach `0`.

### Complexity & Honesty Note for Viva
- **Time Complexity:** `O(N log N)` due to sorting `N` members, followed by a linear `O(N)` two-pointer pass.
- **Transaction Bound:** Produces at most `N - 1` transfers for `N` non-zero members.
- **Important Caveat:** Finding the *strict mathematical minimum* number of transfers for arbitrary balances is NP-hard (reducible from Subset Sum, because exact zero-sum subsets can sometimes settle independently). The greedy algorithm is fast, deterministic, preserves every member's exact net balance, and substantially reduces transfer count, though it does not claim global optimality on all inputs.
