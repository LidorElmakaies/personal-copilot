import Switch from '../form/Switch';
import GlowCard from './GlowCard';
import Row from './Row';

export default { component: GlowCard, parameters: { language: 'en' } };

// The standard card: Rows, the last one without its border. The words are the story's own.
const Card = ({ reminders, prompt, card, billing }) => (
  <GlowCard>
    <Row
      title={reminders}
      subtitle={prompt}
      right={<Switch value onValueChange={() => {}} />}
    />
    <Row title={card} subtitle={billing} last />
  </GlowCard>
);

export const WithRows = {
  render: () => (
    <Card
      reminders="Reminders"
      prompt="21:00 · On each card’s billing day"
      card="MAX ••4821"
      billing="Billing day: the 10th"
    />
  ),
};

export const Hebrew = {
  parameters: { language: 'he' },
  render: () => (
    <Card
      reminders="תזכורות"
      prompt="21:00 · ביום החיוב של כל כרטיס"
      card="MAX ••4821"
      billing="יום חיוב: ה־10 בחודש"
    />
  ),
};
