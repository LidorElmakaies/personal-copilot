import { useEffect, useState } from 'react';
import { EXAMPLE_PHOTOS } from '../../../../../assets/example-photos';
import PhotoViewer from '../../composite/PhotoViewer';
import PhotoStrip from './PhotoStrip';

export default { component: PhotoStrip, parameters: { language: 'en' } };

// × removes and + adds an example photo, here only; a tap opens it full screen.
const Strip = ({ count }) => {
  const [photos, setPhotos] = useState(EXAMPLE_PHOTOS.slice(0, count));
  const [added, setAdded] = useState(0);
  const [opened, setOpened] = useState(null);
  const add = () => {
    const { source } = EXAMPLE_PHOTOS[added % EXAMPLE_PHOTOS.length];
    setPhotos([...photos, { id: `added-${added}`, source }]);
    setAdded(added + 1);
  };
  return (
    <>
      <PhotoStrip
        photos={photos}
        onAdd={add}
        onRemove={(id) => setPhotos(photos.filter((p) => p.id !== id))}
        onPressPhoto={setOpened}
      />
      <PhotoViewer
        photos={photos}
        index={opened}
        onClose={() => setOpened(null)}
        onRemove={(id) => setPhotos(photos.filter((p) => p.id !== id))}
      />
    </>
  );
};

export const None = { render: () => <Strip count={0} /> };
export const One = { render: () => <Strip count={1} /> };
export const Two = { render: () => <Strip count={2} /> };
export const Four = { render: () => <Strip count={4} /> };
export const Eight = { render: () => <Strip count={8} /> };
// No handlers: no × and no add tile.
export const ViewOnly = { args: { photos: EXAMPLE_PHOTOS.slice(0, 3) } };
export const Large = {
  args: { photos: EXAMPLE_PHOTOS, large: true, onPressPhoto: () => {} },
};
export const WontLoad = {
  args: {
    photos: [{ id: 'gone', source: { uri: 'file:///gone.jpg' } }],
    onAdd: () => {},
    onRemove: () => {},
  },
};
export const Hebrew = {
  parameters: { language: 'he' },
  render: () => <Strip count={2} />,
};
export const HebrewEight = {
  parameters: { language: 'he' },
  render: () => <Strip count={8} />,
};

// A photo's state while the queue sends it (artboards 36–37): waiting, sending with its %, refused.
const STATES = [
  { state: 'waiting' },
  { state: 'sending', progress: 0.6 },
  { state: 'refused' },
].map((veil, i) => ({ ...EXAMPLE_PHOTOS[i], ...veil }));
export const States = {
  args: {
    photos: STATES,
    large: true,
    onRemove: () => {},
    onRetry: () => {},
    onPressPhoto: () => {},
  },
};
export const StatesSmall = {
  args: { photos: STATES, onAdd: () => {}, onRemove: () => {} },
};
export const HebrewStates = {
  parameters: { language: 'he' },
  args: States.args,
};
// The ring filling as a photo goes up, again and again.
const Filling = () => {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const timer = setInterval(
      () => setProgress((p) => (p >= 1 ? 0 : Math.min(1, p + 0.04))),
      120,
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <PhotoStrip
      large
      photos={[{ ...EXAMPLE_PHOTOS[0], state: 'sending', progress }]}
      onRemove={() => {}}
    />
  );
};
export const Sending = { render: () => <Filling /> };
