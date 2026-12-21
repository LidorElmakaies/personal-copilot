import { render, screen } from '@testing-library/react-native';
import ProgressRing from './ProgressRing';

describe('ProgressRing', () => {
  const halves = () => screen.queryAllByTestId('ring-half');

  it('says how far it is, 0–100', async () => {
    await render(
      <ProgressRing progress={0.426} color="#0ff" trackColor="#333" />,
    );
    expect(screen.getByRole('progressbar').props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: 43,
    });
  });

  it('draws the right half up to half way, then the left half too', async () => {
    await render(<ProgressRing progress={0} color="#0ff" trackColor="#333" />);
    expect(halves()).toHaveLength(0);
    await render(
      <ProgressRing progress={0.3} color="#0ff" trackColor="#333" />,
    );
    expect(halves()).toHaveLength(1);
    await render(
      <ProgressRing progress={0.8} color="#0ff" trackColor="#333" />,
    );
    expect(halves()).toHaveLength(2);
  });

  it('keeps out-of-range progress in 0–100', async () => {
    await render(
      <ProgressRing progress={1.7} color="#0ff" trackColor="#333" />,
    );
    expect(screen.getByRole('progressbar').props.accessibilityValue.now).toBe(
      100,
    );
  });
});
