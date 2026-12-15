'use client';

type Props = { url: string; type: 'image' | 'video'; onClose: () => void };

// Full-screen viewer for photos and videos.
// Note: this discourages casual saving (no right-click menu), but a screenshot can always be taken.
export default function MediaViewer({ url, type, onClose }: Props) {
  return (
    <div className="viewer" onClick={onClose}>
      <div className="viewer-inner" onClick={(e) => e.stopPropagation()}>
        <button className="viewer-close" onClick={onClose} aria-label="Close">✕</button>
        {type === 'image' ? (
          <img src={url} alt="Shared photo" draggable={false} onContextMenu={(e) => e.preventDefault()} />
        ) : (
          <video src={url} controls autoPlay controlsList="nodownload" onContextMenu={(e) => e.preventDefault()} />
        )}
      </div>
    </div>
  );
}
