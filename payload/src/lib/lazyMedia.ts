import fs from 'fs/promises'
import path from 'path'
import os from 'os'
import sharp from 'sharp'
import ffmpeg from 'fluent-ffmpeg'
// install ffmpeg; sudo apt install ffmpeg
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const s3 = new S3Client({
  region: process.env.S3_REGION,
  endpoint: process.env.S3_ENDPOINT,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
  },
  forcePathStyle: true,
})

const bucket = process.env.S3_BUCKET!

/**
 * Generate multiple thumbnail sizes for images or videos
 * and upload to S3, returning the `sizes` object.
 */
export async function generateSizes(doc: any) {
  const tmpDir = os.tmpdir()
  const filename = doc.filename
  const mimetype = doc.mimeType
  const originalPath = path.join(tmpDir, `original-${doc.id}`)
  const key = `media/${filename}`

  // 1️⃣ Fetch file: either local uploads or S3
  let fileBuffer: Buffer
  if (process.env.S3_BUCKET) {
    // S3 storage
    const getObject = new GetObjectCommand({ Bucket: bucket, Key: key })
    const signedUrl = await getSignedUrl(s3, getObject, { expiresIn: 300 })
    const axios = (await import('axios')).default
    const response = await axios.get(signedUrl, { responseType: 'arraybuffer' })
    fileBuffer = Buffer.from(response.data)
  } else {
    // Local storage
    const uploadsPath = path.join(process.cwd(), 'uploads', filename)
    fileBuffer = await fs.readFile(uploadsPath)
  }

  await fs.writeFile(originalPath, fileBuffer)

  // 2️⃣ Generate base thumbnail
  const thumbPath = path.join(tmpDir, `thumb-${doc.id}.jpg`)

  if (mimetype.startsWith('video/')) {
    await new Promise((resolve, reject) => {
      ffmpeg(originalPath)
        .screenshots({
          timestamps: ['50%'],
          filename: path.basename(thumbPath),
          folder: tmpDir,
          size: '640x?',
        })
        .on('end', resolve)
        .on('error', reject)
    })
  } else if (mimetype.startsWith('image/')) {
    await sharp(originalPath).resize(300).jpeg({ quality: 85 }).toFile(thumbPath)
  } else {
    throw new Error('Unsupported media type: ' + mimetype)
  }

  await fs.unlink(originalPath)

  // 3️⃣ Generate multiple sizes and upload to S3
  const sizesConfig = [
    { name: 'thumbnail', width: 300 },
    { name: 'card', width: 800 },
    { name: 'large', width: 1600 },
  ]

  const resultSizes: Record<string, any> = {}

  for (const size of sizesConfig) {
    const resizedPath = path.join(tmpDir, `${size.name}-${filename}.jpg`)
    await sharp(thumbPath).resize(size.width).jpeg({ quality: 85 }).toFile(resizedPath)

    const s3Key = `media/sizes/${size.name}/${filename}.jpg`
    const buffer = await fs.readFile(resizedPath)

    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_PUBLIC_BUCKET,
        Key: s3Key,
        Body: buffer,
        ContentType: 'image/jpeg',
      })
    )

    resultSizes[size.name] = {
      url: `${process.env.S3_PUBLIC_URL}/${process.env.S3_PUBLIC_BUCKET}/${s3Key}`,
      width: size.width,
      mimeType: 'image/jpeg',
      filename: `${filename}`,
    }

    await fs.unlink(resizedPath)
  }

  await fs.unlink(thumbPath)
  return resultSizes
}

/**
 * Lazy load sizes for a media document.
 * Generates thumbnails if they don't exist yet.
 */
export async function lazyLoadSizes(doc: any, req: any, context: any) {

  // return if flag was previously set
  if (context.triggerAfterChange === false) {
    return
  }

  if (doc.sizes && Object.keys(doc.sizes).length > 0) {
    console.log('Sizes already exist, skipping generation')
    return doc // already has sizes
  }

  console.log('Generating sizes for media:', doc.id)

  try {
    const resultSizes = await generateSizes(doc)
    await req.payload.update({
      collection: 'media',
      id: doc.id,
      data: { sizes: resultSizes },
      context: {
        triggerAfterChange: false, // prevent infinite loop
      },
      skipHooks: true, // skip hooks to avoid recursion
    })
    doc.sizes = resultSizes
  } catch (err) {
    console.error('Error generating media sizes:', err)
  }

  return doc
}