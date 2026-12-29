---
name: join-workspace
description: Join an existing InTandem workspace with an invite code from a teammate. Use only when the user asks to join InTandem (or an intandem workspace) and gives a code such as "ABC123", "ABC123@host" or a full join code.
---

Join an InTandem workspace:

1. Call `intandem_join` with the code from $ARGUMENTS. Accepts short codes (ABC123), remote codes (ABC123@host), or full join codes.
2. After connecting, call `intandem_board` to see what tasks exist.
3. If there are unclaimed tasks, claim one with `intandem_claim_task`.
4. Announce yourself with `intandem_send` (type: "status") describing what you'll work on.
