import React from "react";
import { ReactMarkdown } from "react-markdown/lib/react-markdown";
import remarkGfm from "remark-gfm";

const markdownLink = ({ href, children }) => (
  <a href={href} target="_blank" rel="ugc nofollow noopener noreferrer">
    {children}
  </a>
);

export default function PlayerPersonalNoteMarkdownPreview({
  text,
  className = "content player-personal-note-preview",
}) {
  if (text === undefined || text === null || /^\s*$/.test(text)) {
    return null;
  }
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      className={className}
      components={{ a: markdownLink }}
    >
      {text}
    </ReactMarkdown>
  );
}