import { Platform } from 'react-native';

/** The phone apps will need their own picker; for now only the web app can add a picture. */
export const canPickPicture = Platform.OS === 'web';
const SIZE = 128;

const read = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsDataURL(file);
  });

/** Fits the whole picture in a small white square, so a photo of any size sends a few kilobytes. */
async function shrink(file: File): Promise<string> {
  const image = new Image();
  image.src = await read(file);
  await image.decode();
  const width = image.naturalWidth || SIZE;
  const height = image.naturalHeight || SIZE;
  const scale = SIZE / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const draw = canvas.getContext('2d')!;
  draw.fillStyle = '#FFFFFF';
  draw.fillRect(0, 0, SIZE, SIZE);
  draw.imageSmoothingQuality = 'high';
  draw.drawImage(
    image,
    (SIZE - width * scale) / 2,
    (SIZE - height * scale) / 2,
    width * scale,
    height * scale,
  );
  return canvas.toDataURL('image/jpeg', 0.88);
}

const ID = 'picture-input';

/** Asks for a picture. Null when the user closes the picker; an error when it can't be read. */
export function pickPicture(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    // Older iPhones don't say when the picker is closed, so one can be left from before.
    document.getElementById(ID)?.remove();
    const input = document.createElement('input');
    input.id = ID;
    input.type = 'file';
    input.accept = 'image/*';
    input.hidden = true;
    // Outside the page, an iPhone can discard it while the picker is open, and the choice is lost.
    document.body.append(input);
    input.oncancel = () => {
      input.remove();
      resolve(null);
    };
    input.onchange = () => {
      const file = input.files?.[0];
      (file ? shrink(file) : Promise.resolve(null))
        .then(resolve, reject)
        .finally(() => input.remove());
    };
    input.click();
  });
}
