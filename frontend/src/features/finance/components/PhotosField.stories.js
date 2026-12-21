import { useState } from 'react';
import { EXAMPLE_PHOTOS, pickExamplePhotos } from '../mocks';
import PhotosField from './PhotosField';

export default { component: PhotosField, parameters: { language: 'en' } };

// Camera adds one example photo, Gallery two, here only.
const Field = ({ count = 0, pickPhotos = pickExamplePhotos }) => {
  const [photos, setPhotos] = useState(EXAMPLE_PHOTOS.slice(0, count));
  return (
    <PhotosField photos={photos} onChange={setPhotos} pickPhotos={pickPhotos} />
  );
};

// As the real camera when its permission is refused: + then Camera shows the notice (artboards 34–35).
const refusingCamera = async (source) => {
  if (source === 'camera') throw { denied: true };
  return pickExamplePhotos(source);
};

export const Empty = { render: () => <Field /> };
export const One = { render: () => <Field count={1} /> };
export const Eight = { render: () => <Field count={8} /> };
export const Hebrew = {
  parameters: { language: 'he' },
  render: () => <Field count={2} />,
};
export const CameraRefused = {
  render: () => <Field count={1} pickPhotos={refusingCamera} />,
};
export const HebrewCameraRefused = {
  parameters: { language: 'he' },
  render: () => <Field count={1} pickPhotos={refusingCamera} />,
};
