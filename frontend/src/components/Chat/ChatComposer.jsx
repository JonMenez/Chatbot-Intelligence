import { useRef } from 'react';

export function ChatComposer({ message, setMessage, loading, uploading, uploadedFiles, onSubmit, onUpload }) {
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      onUpload(files);
      e.target.value = null; // reset
    }
  };

  return (
    <div className="fixed bottom-3 sm:bottom-6 left-0 right-0 z-40 px-4 sm:px-6 pointer-events-none">
      <div className="max-w-4xl mx-auto w-full pointer-events-auto flex flex-col gap-2 sm:gap-3">
        
        {/* Uploaded files in memory */}
        {uploadedFiles && uploadedFiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-2 animate-fade-in">
            {uploadedFiles.map((filename, i) => (
              <div
                key={i}
                className="px-3 py-1.5 rounded-full border border-white/5 glass-panel text-[10px] text-on-surface-variant font-medium tracking-wide hover:bg-white/5 hover:text-on-surface transition-all duration-300 font-mono shadow-sm cursor-default"
                title="Document loaded in Vector Store"
              >
                📄 {filename}
              </div>
            ))}
          </div>
        )}

        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileChange} 
          accept=".pdf,.txt" 
          className="hidden"
          multiple
        />

        <form
          onSubmit={onSubmit}
          className="flex items-center gap-1.5 sm:gap-2 pl-3.5 sm:pl-5 pr-1 sm:pr-1.5 py-1 sm:py-1.5 rounded-[1.25rem] sm:rounded-[1.5rem] ghost-border glass-panel shadow-lg focus-within:primary-glow transition-all duration-300"
        >
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ask me anything..."
            disabled={loading || uploading}
            className="flex-1 min-w-0 bg-transparent border-0 focus:ring-0 text-sm sm:text-[15px] px-1 py-1.5 sm:py-2.5 placeholder:text-on-surface-variant/45 text-on-surface font-body outline-none focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading || uploading}
            className={`w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center shrink-0 rounded-full transition-all duration-300 hover:bg-white/5 ${
              uploading 
                ? 'text-primary animate-pulse' 
                : 'text-on-surface-variant/45 hover:text-primary'
            }`}
            aria-label="Upload document"
          >
            <span className={`material-symbols-outlined text-[18px] sm:text-[20px] ${uploading ? 'animate-spin' : ''}`}>
              {uploading ? 'sync' : 'attach_file'}
            </span>
          </button>
          <button
            type="submit"
            disabled={loading || uploading || !message.trim()}
            className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-full flex items-center justify-center text-on-primary font-headline text-base sm:text-lg font-extrabold leading-none hover:scale-105 active:scale-95 transition-all duration-300 disabled:opacity-45 disabled:hover:scale-100 bg-[linear-gradient(135deg,var(--color-primary),var(--color-primary-container))] primary-glow"
            aria-label="Send"
          >
            ›
          </button>
        </form>
        <p className="text-center font-label text-[9px] sm:text-[10px] text-on-surface-variant/35 sm:text-on-surface-variant/40 tracking-[0.18em] sm:tracking-[0.28em] uppercase">
          Quantum encryption active • Ethereal v2.0
        </p>
      </div>
    </div>
  );
}
