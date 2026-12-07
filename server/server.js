import 'dotenv/config';
import mongoose from 'mongoose';
import connectDb from './config/db.js';
import { createApp } from './app.js';

// Render supplies its assigned HTTPS origin, so generated QR links work on phones.
if (process.env.NODE_ENV === 'production' && process.env.RENDER_EXTERNAL_URL) {
  process.env.FRONTEND_URL = process.env.RENDER_EXTERNAL_URL;
}
for (const key of ['MONGO_URL', 'JWT_SECRET', 'FRONTEND_URL', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
  if (!process.env[key]) throw new Error('Missing required environment variable: ' + key);
}

// Accept traffic only after the database has connected.
await connectDb();
const server = createApp().listen(process.env.PORT || 8080, '0.0.0.0', () => {
  console.log('Kawach server started');
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  });
}
