import { isImageFile, isVideoFile } from "../../../lib/fileUtils";

export enum RendererType {
  CODE = "code",
  IMAGE = "image",
  VIDEO = "video",
}

export function getRendererType(filePath: string): RendererType {
  if (isImageFile(filePath)) return RendererType.IMAGE;
  if (isVideoFile(filePath)) return RendererType.VIDEO;
  return RendererType.CODE;
}
