import mongoose from "mongoose";

const connectDb = async () => {
  try {
      await mongoose.connect(process.env.MONGO_URL, { serverSelectionTimeoutMS: 15000 });
      console.log('Connected to MongoDB');
  } catch {
      // Never log the connection URI or the original error's credential-bearing text.
      console.error('MongoDB connection failed. Check the URI and Atlas network access.');
      throw new Error('Database connection failed', { cause: undefined });
  }
};

export default connectDb
