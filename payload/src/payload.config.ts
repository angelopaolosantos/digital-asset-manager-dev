import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Vendors } from './collections/Vendors'
import { VendorSubscriptions } from './collections/VendorSubscriptions'
import { s3Storage } from '@payloadcms/storage-s3'
import { downloadZipHandler } from './endpoints/downloadZip'


const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
  },
  collections: [Users, Vendors, VendorSubscriptions, Media,],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || '',
    },
  }),
  endpoints: [
    {
      path: '/download-zip',
      method: 'get',
      handler: downloadZipHandler,
    }
  ],

  sharp,
  plugins: [
    s3Storage({
      collections: {
        media: {
          prefix: `media`,      
        },
      },
      bucket: process.env.S3_BUCKET ?? "http://localhost:9000",
      config: {
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "supabase_storage_admin",
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "supabase_storage_password",
        },
        region: process.env.S3_REGION,
        endpoint: process.env.S3_ENDPOINT,
      },
    }),
  ],
})
