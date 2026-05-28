# Payload MongoDB Transaction Retry Reproduction

This folder follows Payload's community reproduction structure.

Copy `test/_community` into a fork of `payloadcms/payload`, then run:

```bash
pnpm install
pnpm test:int _community
```

The reproduction checks four behaviors:

1. Payload Local API writes start MongoDB transactions by default.
2. `disableTransaction: true` bypasses Payload's transaction start.
3. Payload does not retry the whole operation when a write fails with `TransientTransactionError`.
4. MongoDB driver's `session.withTransaction()` does retry the whole transaction callback for the same transient error.
