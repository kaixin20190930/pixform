export class JobFailure extends Error {
  readonly jobId?: string;

  constructor(message: string, jobId?: string) {
    super(message);
    // Only the public task reference belongs in support emails, never a signed token.
    if (typeof jobId === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(jobId)) {
      this.jobId = jobId;
    }
  }
}

export function JobError({ error }: { error: string | Error }) {
  if (!error) return null;
  const id = error instanceof JobFailure ? error.jobId : undefined;
  return <p className="error" role="alert">
    {typeof error === "string" ? error : error.message}
    {id && <span className="job-support">
      <span>Task ID <code>{id}</code></span>
      <a href={`mailto:hello@pixform.ai?subject=Pixform%20task%20${id}&body=Please%20check%20failed%20task%20${id}.`}>Contact support</a>
    </span>}
  </p>;
}
