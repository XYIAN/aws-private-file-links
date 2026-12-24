export interface FileDetails {
  name: string;
  contentType: string;
  sizeInBytes: number;
}

export interface NewFile extends FileDetails {
  id: string;
  ownerId: string;
}

export interface StoredFile {
  id: string;
  ownerId: string;
  name: string;
}
