import { useLocalSearchParams } from 'expo-router';
import { StatementReadingScreen } from '../src/features/finance';

export default function FinanceReading() {
  const { id, source } = useLocalSearchParams();
  return <StatementReadingScreen id={id} source={source} />;
}
