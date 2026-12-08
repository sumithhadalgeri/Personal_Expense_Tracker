import { ExpenseTrackerApp } from '../frontend/src/ExpenseTrackerApp';
import { httpExpenseClient } from '../frontend/src/api';
import { previewExpenseClient } from './previewClient';

const hasExplicitApiUrl = Boolean(import.meta.env.VITE_API_URL?.trim());
const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export default function App() {
  const client = hasExplicitApiUrl || isLocalHost ? httpExpenseClient : previewExpenseClient;
  return <ExpenseTrackerApp client={client} />;
}
