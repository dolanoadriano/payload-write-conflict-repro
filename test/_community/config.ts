import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { buildConfig, type CollectionConfig } from 'payload'

export const ScratchItems: CollectionConfig = {
  slug: 'scratch-items',
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
  ],
}

export default buildConfig({
  secret: 'payload-mongo-transaction-repro-secret',
  db: mongooseAdapter({
    url: process.env.DATABASE_URI || process.env.MONGODB_URI || '',
    transactionOptions: {
      readConcern: { level: 'local' },
      writeConcern: { w: 'majority' },
    },
  }),
  collections: [ScratchItems],
})
