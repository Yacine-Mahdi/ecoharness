import { describeError } from '../lib/api';

export default function ApiError({ error }: { error: string }) {
  return (
    <div className="error" role="alert">
      {describeError(error)}
      <details style={{ marginTop: 6, whiteSpace: 'normal' }}>
        <summary>Technical details</summary>
        <code>{error}</code>
      </details>
    </div>
  );
}
