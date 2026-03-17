// collections/Media.ts
import { CollectionConfig, CollectionBeforeChangeHook } from 'payload'
import { lazyLoadSizes } from '@/lib/lazyMedia'
import { date } from 'payload/shared'

const setTitleFromFilename: CollectionBeforeChangeHook = async ({
  data,
  operation,
}) => {
  // Only set on create
  if (operation !== 'create') return data

  if (!data?.filename || data.title) return data

  const title = data.filename
    .replace(/\.[^/.]+$/, '') // remove extension
    .replace(/[-_]+/g, ' ')
    .trim()

  return {
    ...data,
    title,
  }
}

const setStoragePath: CollectionBeforeChangeHook = async ({
  data,
  req,
  context
}) => {

  if (context.triggerBeforeChange === false) {
    return
  }

  // Only run on create or when a new file is uploaded
  if (!data?.filename || !data.vendor) return data

  // Fetch vendor document
  const vendor = await req.payload.findByID({
    collection: 'vendors',
    id: data.vendor,
  })

  // Prefer slug, fallback to sanitized name
  const vendorSegment =
    vendor.slug ??
    vendor.name
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')

  if (!vendorSegment) return data

  // Example path logic
  // Adjust if you use vendor-based folders, dates, etc.
  const path = `${process.env.S3_BUCKET}/${vendorSegment}/${data.filename}`

  console.log('Setting storage path for media:', path)

  context.triggerBeforeChange = false // prevent infinite loop if update triggers beforeChange again

  return {
    ...data,
    storagePath: path,
  }
}

export const Media: CollectionConfig = {
  slug: 'media',
  upload: {
    disableLocalStorage: true,
    mimeTypes: ["image/*", "video/*"],
    adminThumbnail: ({ doc }) => {
      type SizeEntry = { url: string }
      type Sizes = {
      thumbnail?: SizeEntry
      }

      const sizes = doc.sizes as Sizes | undefined
      const mimetype = doc.mimeType as string | undefined

      // If the file is a video, return a specific placeholder or generated poster URL
      if (mimetype?.includes('video')) {
        return sizes?.thumbnail?.url || '/video-placeholder.png' // fallback to a static placeholder
      }

      if (sizes?.thumbnail) {
        return sizes.thumbnail.url
      }
      
      return null
    }
  },
  admin: {
    useAsTitle: 'title',
    listSearchableFields: ['title', 'tags'],
    defaultColumns: ['filename', 'vendor', 'tags', 'updatedDate', 'createdDate'],
    components: {
       beforeList: [ '/src/components/DownloadZipButton#DownloadZipButton' ]
    },
  },
  access: {
    read: ({ req }) => {
      const user = req.user

      // Admin can read all media
      if (user?.role === 'admin') return true

      const or: any[] = []

      // public media is accessible to everyone
      or.push({ accessLevel: { equals: 'public' } })

      // vendor can read their own media
      if (user?.role === 'vendor' && user.vendor) {
        or.push({
          vendor: { equals: user.vendor },
        },)
      }

      if (user?.role === 'client' && user.subscribedVendors?.length) {
        or.push({
          and: [
            { accessLevel: { equals: 'subscriber' } },
            {
              vendor: {
                in: user.subscribedVendors,
              }
            },
          ]
        })
      }

      if (user?.id) {
        or.push({
          and: [
            { accessLevel: { equals: 'exclusive' } },
            { allowedClients: { contains: user.id } },
          ],
        })
      }

      // 🚨 ALWAYS return ONE Where object
      return { or }
    },
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: false,
    },
    {
      name: 'vendor',
      type: 'relationship',
      relationTo: 'vendors',
      required: true,
    },
    {
      name: 'accessLevel',
      type: 'select',
      defaultValue: 'subscriber',
      options: [
        { label: 'Public', value: 'public' },
        { label: 'Subscriber', value: 'subscriber' },
        { label: 'Exclusive', value: 'exclusive' },
        { label: 'Private', value: 'private' },
      ],
    },
    {
      name: 'allowedClients',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      admin: {
        condition: (_, siblingData) =>
          siblingData.accessLevel === 'exclusive',
      },
    },
    {
      name: 'tags',
      type: 'text',
      hasMany: true,
    },
    {
      name: 'usageRights',
      type: 'textarea',
    },
    {
      name: 'expirationDate',
      type: 'date',
    },
    {
      name: 'downloadable',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'storagePath',
      type: 'text',
      admin: { readOnly: true },
    },
    {
      name: 'sizes',
      type: 'json',
    }
  ],
  hooks: {
    beforeChange: [
      setTitleFromFilename,
      setStoragePath,
      // async ({ data, req, operation, collection, originalDoc, context }) => {
      //   // Only run on create or when a new file is uploaded. Check documentation for all available parameters
      //   console.log(data, operation, collection, originalDoc, context)

      //   return data
      // }
    ],
    afterRead: [
      async ({ doc, req, context }) => {
        console.log(doc)
        console.log("checking...")
        if (!doc) return doc

        // Only generate if sizes are missing
        if (!doc.sizes || Object.keys(doc.sizes).length === 0) {
          console.log('Sizes missing, generating...')
        }
        try {
          const updatedDoc = await lazyLoadSizes(doc, req, context)
          return updatedDoc
        } catch (err) {
          console.error('Error generating media sizes in afterRead:', err)
          return doc
        }
      },
    ],
  }
}

