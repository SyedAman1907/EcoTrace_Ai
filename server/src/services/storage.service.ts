import { v2 as cloudinary } from 'cloudinary';
import fs from 'fs/promises';
import path from 'path';
import { env } from '../config/env';
import { generateSecureToken, sha256 } from '../utils/crypto';

export interface StoredImageResult {
  imageUrl: string;
  publicId: string | null;
  imageHash: string;
  mimeType: string;
  sizeBytes: number;
}

class StorageService {
  private cloudinaryConfigured: boolean;

  constructor() {
    this.cloudinaryConfigured = Boolean(
      env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
    );
    if (this.cloudinaryConfigured) {
      cloudinary.config({
        cloud_name: env.CLOUDINARY_CLOUD_NAME,
        api_key: env.CLOUDINARY_API_KEY,
        api_secret: env.CLOUDINARY_API_SECRET,
      });
    }
  }

  public async uploadImage(
    buffer: Buffer,
    mimeType: string,
    folder = 'ecotrace/waste'
  ): Promise<StoredImageResult> {
    const imageHash = sha256(buffer);
    const sizeBytes = buffer.length;

    if (this.cloudinaryConfigured) {
      const result = await new Promise<{ secure_url: string; public_id: string }>(
        (resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            {
              folder,
              resource_type: 'image',
              transformation: [{ quality: 'auto:good', fetch_format: 'auto' }],
            },
            (error, res) => {
              if (error || !res) {
                reject(error || new Error('Cloudinary upload failed'));
                return;
              }
              resolve({ secure_url: res.secure_url, public_id: res.public_id });
            }
          );
          uploadStream.end(buffer);
        }
      );

      return {
        imageUrl: result.secure_url,
        publicId: result.public_id,
        imageHash,
        mimeType,
        sizeBytes,
      };
    }

    // Local disk fallback for development/testing when Cloudinary credentials are not set
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const filename = `${Date.now()}-${generateSecureToken(8)}.${ext}`;
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });
    await fs.writeFile(path.join(uploadsDir, filename), buffer);

    return {
      imageUrl: `/uploads/${filename}`,
      publicId: null,
      imageHash,
      mimeType,
      sizeBytes,
    };
  }

  public async deleteImage(publicId: string): Promise<boolean> {
    if (!this.cloudinaryConfigured || !publicId) return false;
    try {
      const res = await cloudinary.uploader.destroy(publicId);
      return res.result === 'ok';
    } catch {
      return false;
    }
  }

  public isCloudinaryConfigured(): boolean {
    return this.cloudinaryConfigured;
  }

  public async pingCloudinary(): Promise<boolean> {
    if (!this.cloudinaryConfigured) return false;
    try {
      const res = await cloudinary.api.ping();
      return res.status === 'ok';
    } catch {
      return false;
    }
  }
}

export const storageService = new StorageService();
