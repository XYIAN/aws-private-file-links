import type { StoredFile } from './stored-file.ts';

export type AccessPolicy = (userId: string, file: StoredFile) => boolean;

export const ownerOnly: AccessPolicy = (userId, file) => file.ownerId === userId;
