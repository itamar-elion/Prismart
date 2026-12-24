import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/** Of the longer side. The reader shrinks anything larger by itself. */
const LONGEST = 2576;

export type Photo = { uri: string; base64: string };

export const mayUseCamera = async (): Promise<boolean> => (await ImagePicker.requestCameraPermissionsAsync()).granted;

/** Empty when the person changed their mind. */
export async function takePhoto(): Promise<Photo[]> {
  return prepared(await ImagePicker.launchCameraAsync({ mediaTypes: 'images' }));
}

export async function pickPhotos(most: number): Promise<Photo[]> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: 'images', allowsMultipleSelection: most > 1, selectionLimit: most, orderedSelection: true,
  });
  return (await prepared(picked)).slice(0, most);
}

/** One after the other: several full photos at once may not fit in the memory of the phone. */
async function prepared({ assets }: ImagePicker.ImagePickerResult): Promise<Photo[]> {
  const photos: Photo[] = [];
  for (const { uri } of assets ?? []) {
    // Shrunk while it is opened, and never enlarged.
    const context = ImageManipulator.manipulate(uri, { maxWidth: LONGEST, maxHeight: LONGEST });
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
    context.release();
    image.release();
    // The browser puts the kind of the file before it.
    photos.push({ uri: saved.uri, base64: saved.base64!.replace(/^data:[^,]*,/, '') });
  }
  return photos;
}
