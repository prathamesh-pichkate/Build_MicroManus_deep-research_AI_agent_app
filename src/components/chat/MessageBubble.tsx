import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import ArtifactCard from "./ArtifactCard";

export interface UIMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  artifact?: { type: "pdf"; title: string; url: string } | null;
  artifacts?: { type: "pdf"; title: string; url: string }[];
  statusSteps?: string[];
  pending?: boolean;
}

export default function MessageBubble({ message }: { message: UIMessage }) {
  const isUser = message.role === "user";
  const artifacts = message.artifacts ?? (message.artifact ? [message.artifact] : []);

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] sm:max-w-[75%] ${isUser ? "" : "w-full"}`}>
        {!isUser && message.statusSteps && message.statusSteps.length > 0 && (
          <div className="mb-2 space-y-1">
            {message.statusSteps.map((step, i) => (
              <div
                key={i}
                className="flex items-center gap-2 text-xs text-neutral-500"
              >
                <span className="h-1 w-1 rounded-full bg-neutral-600" />
                {step}
              </div>
            ))}
          </div>
        )}

        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
            isUser
              ? "bg-brand-600 text-white"
              : "border border-neutral-800 bg-neutral-900 text-neutral-100"
          }`}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : message.content ? (
            <div className="prose prose-sm prose-invert max-w-none prose-p:my-2 prose-headings:my-3 prose-pre:bg-neutral-950">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
            </div>
          ) : message.pending ? (
            <span className="inline-flex gap-1">
              <Dot />
              <Dot delay="150ms" />
              <Dot delay="300ms" />
            </span>
          ) : null}
        </div>

        {artifacts.map((a, i) => (
          <ArtifactCard key={i} title={a.title} url={a.url} />
        ))}
      </div>
    </div>
  );
}

function Dot({ delay = "0ms" }: { delay?: string }) {
  return (
    <span
      className="h-1.5 w-1.5 animate-bounce rounded-full bg-neutral-500"
      style={{ animationDelay: delay }}
    />
  );
}
