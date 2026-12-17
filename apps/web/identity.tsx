import { useState } from "react";
type Document = { text: string; revision: string };
export function IdentityEditor({
  file,
  api,
}: {
  file: "USER.md" | "SOUL.md";
  api: (path: string, body?: object) => Promise<Document>;
}) {
  const [doc, setDoc] = useState<Document>(),
    [text, setText] = useState(""),
    [busy, wait] = useState(false),
    [notice, status] = useState("");
  const dirty = doc && text !== doc.text;
  async function request(save: boolean) {
    if (
      !save &&
      dirty &&
      !window.confirm("Discard your edits and reload from disk?")
    )
      return;
    wait(true);
    status("");
    try {
      const next = await api(
        "identity/" + file,
        save ? { text, revision: doc?.revision } : undefined,
      );
      setDoc(next);
      setText(next.text);
      if (save) status("Saved for the next model request.");
    } catch (e) {
      status(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <article>
      <h3>{file}</h3>
      <p>
        {file === "SOUL.md"
          ? "The voice and judgment shared by all conversations and specialists. Keep personal details out."
          : "Private preferences sent to the primary assistant’s model. Include only details you’re comfortable sharing with your provider."}
      </p>
      {doc && (
        <textarea
          aria-label={file}
          rows={12}
          value={text}
          disabled={busy}
          onChange={(e) => {
            setText(e.target.value);
            status("");
          }}
        />
      )}
      <div className="line">
        {doc && (
          <button
            type="button"
            disabled={busy || !dirty}
            onClick={() => request(true)}
          >
            Save {file}
          </button>
        )}
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => request(false)}
        >
          {doc ? "Reload " : "Edit "}
          {file}
        </button>
      </div>
      <small role="status">{notice}</small>
    </article>
  );
}
