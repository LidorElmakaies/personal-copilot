import { useLocalSearchParams } from 'expo-router';
import { StatementReviewScreen } from '../src/features/finance';

export default function FinanceReview() {
  return <StatementReviewScreen id={useLocalSearchParams().id} />;
}
