// src/endpoints/downloadZip.ts
import { PayloadHandler } from 'payload';
import archiver from 'archiver';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

// ... S3 client initialization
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

export const downloadZipHandler: PayloadHandler = async (req) => {
  // 1. Auth check using req.user
  if (!req.user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = req.url as string | URL; // Type assertion for URL parsing

  // 2. Parse IDs from searchParams
  const { searchParams } = new URL(url);
  const ids = searchParams.get('ids');
  if (!ids) return new Response('No IDs provided', { status: 400 });
  const mediaIds = ids.split(',');

  // 3. Find files (req.payload is available on the request object)
  const { docs } = await req.payload.find({
    collection: 'media',
    where: { id: { in: mediaIds } },
    user: req.user,
    overrideAccess: false,
  });

  if (docs.length === 0) {
    return Response.json({ error: 'No accessible files' }, { status: 403 });
  }

  // 4. Create the ZIP stream
  const archive = archiver('zip', { zlib: { level: 5 } });
  
  // Convert archiver stream to a Web ReadableStream for Next.js response
  const readable = new ReadableStream({
    start(controller) {
      archive.on('data', (chunk) => controller.enqueue(chunk));
      archive.on('end', () => controller.close());
      archive.on('error', (err) => controller.error(err));
    }
  });

  // Start processing files in the background
  (async () => {
    for (const doc of docs) {
      try {
        if (!doc.filename) continue; // Skip if no filename
        const key = `media/${doc.filename}` as string | undefined; // Assuming filename is the S3 key
        console.log(`Adding file to ZIP: ${key}`);

        const command = new GetObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: key,
        });
        const s3Response = await s3.send(command);
        if (s3Response.Body) {
          archive.append(s3Response.Body as any, { name: doc.filename });
        }
      } catch (err) {
        req.payload.logger.error(`S3 Error: ${err}`);
      }
    }
    await archive.finalize();
  })();

  return new Response(readable, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="media-${Date.now()}.zip"`,
    },
  });
};
