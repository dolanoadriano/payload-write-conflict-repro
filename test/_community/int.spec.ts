import { MongoMemoryReplSet } from 'mongodb-memory-server'
import net from 'node:net'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const makeTransientTransactionError = () =>
  Object.assign(new Error('WriteConflict'), {
    code: 112,
    codeName: 'WriteConflict',
    errorLabels: ['TransientTransactionError'],
    hasErrorLabel(label: string) {
      return this.errorLabels.includes(label)
    },
  })

const makeMongoTransientTransactionError = (payload: Payload) => {
  const MongoServerError = payload.db.connection.base.mongo.MongoServerError

  return new MongoServerError({
    ok: 0,
    errmsg: 'WriteConflict',
    code: 112,
    codeName: 'WriteConflict',
    errorLabels: ['TransientTransactionError'],
  })
}

const getFreePort = async () =>
  new Promise<number>((resolve, reject) => {
    const server = net.createServer()

    server.once('error', reject)
    server.listen(0, () => {
      const address = server.address()
      server.close(() => {
        if (typeof address === 'object' && address?.port) {
          resolve(address.port)
          return
        }

        reject(new Error('Could not allocate a free port for mongod'))
      })
    })
  })

describe.sequential('Mongo transaction retry behavior', () => {
  let replSet: MongoMemoryReplSet
  let payload: Payload

  beforeAll(async () => {
    const mongoPort = await getFreePort()

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, dbName: 'payload-transaction-repro' },
      instanceOpts: [{ port: mongoPort }],
    })

    process.env.DATABASE_URI = replSet.getUri()
    const { default: config } = await import('./config')
    payload = await getPayload({ config })

    // Ensure the collection exists outside a transaction. This avoids testing
    // MongoDB implicit collection creation instead of transaction retry behavior.
    await payload.create({
      collection: 'scratch-items',
      disableTransaction: true,
      data: { title: 'warmup' },
    })
  })

  afterEach(async () => {
    vi.restoreAllMocks()

    await payload.db.deleteMany({
      collection: 'scratch-items',
      where: {},
    })
  })

  afterAll(async () => {
    await payload?.db.destroy?.()
    await replSet?.stop()
  })

  it('Payload Local API starts a Mongo transaction by default', async () => {
    const beginTransactionSpy = vi.spyOn(payload.db, 'beginTransaction')

    await payload.create({
      collection: 'scratch-items',
      data: { title: 'default transaction' },
    })

    expect(beginTransactionSpy).toHaveBeenCalledTimes(1)
  })

  it('Payload Local API does not start a transaction when disableTransaction is true', async () => {
    const beginTransactionSpy = vi.spyOn(payload.db, 'beginTransaction')

    await payload.create({
      collection: 'scratch-items',
      disableTransaction: true,
      data: { title: 'transaction disabled' },
    })

    expect(beginTransactionSpy).not.toHaveBeenCalled()
  })

  it('Payload Local API does not retry the whole create operation on TransientTransactionError', async () => {
    const transientTransactionError = makeTransientTransactionError()
    const dbCreateSpy = vi
      .spyOn(payload.db, 'create')
      .mockRejectedValueOnce(transientTransactionError)

    await expect(
      payload.create({
        collection: 'scratch-items',
        data: { title: 'not retried by Payload createOperation' },
      }),
    ).rejects.toBe(transientTransactionError)

    expect(dbCreateSpy).toHaveBeenCalledTimes(1)
  })

  it('direct MongoDB withTransaction retries the whole callback on TransientTransactionError', async () => {
    const mongoClient = payload.db.connection.getClient()
    const collection = mongoClient
      .db('payload-transaction-repro')
      .collection<{ title: string }>('direct-mongo-retry-items')
    const session = mongoClient.startSession()
    let callbackAttempts = 0

    try {
      await session.withTransaction(async () => {
        callbackAttempts += 1

        if (callbackAttempts === 1) {
          throw makeMongoTransientTransactionError(payload)
        }

        await collection.insertOne({ title: 'created after retry' }, { session })
      })
    } finally {
      await session.endSession()
    }

    await expect(collection.countDocuments()).resolves.toBe(1)
    expect(callbackAttempts).toBe(2)
  })
})
