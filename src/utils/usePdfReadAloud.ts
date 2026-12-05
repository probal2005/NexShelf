import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

export function usePdfReadAloud(pdf: PDFDocumentProxy | undefined, page: number) {
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState('');
  const run = useRef(0);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const supported = typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance === 'function';

  useEffect(() => {
    setReading(false);
    setNotice('');
    return () => {
      run.current += 1;
      if (speech.current) window.speechSynthesis.cancel();
      speech.current = null;
    };
  }, [pdf, page]);

  async function toggle() {
    if (!pdf || !supported) return;
    const version = ++run.current;
    setNotice('');
    if (reading) {
      if (speech.current) window.speechSynthesis.cancel();
      speech.current = null;
      setReading(false);
      return;
    }
    setReading(true);
    const fail = () => {
      if (version !== run.current) return;
      speech.current = null;
      setReading(false);
      setNotice('Could not read this PDF page aloud.');
    };
    try {
      const source = await pdf.getPage(page + 1);
      const content = await source.getTextContent();
      if (version !== run.current) return;
      const text = content.items.flatMap(item => 'str' in item ? [item.str] : []).join(' ').trim();
      if (!text) {
        setReading(false);
        setNotice('This PDF page has no text to read aloud.');
        return;
      }
      const chunks = text.match(/[\s\S]{1,240}(?:\s|$)|[\s\S]{1,240}/gu) ?? [];
      const play = (index: number) => {
        if (version !== run.current) return;
        if (index >= chunks.length) {
          speech.current = null;
          setReading(false);
          return;
        }
        const utterance = new window.SpeechSynthesisUtterance(chunks[index]);
        if (content.lang) utterance.lang = content.lang;
        else if (/[\u0980-\u09FF]/u.test(text)) utterance.lang = 'bn';
        utterance.onend = () => play(index + 1);
        utterance.onerror = fail;
        speech.current = utterance;
        window.speechSynthesis.speak(utterance);
      };
      play(0);
    } catch {
      fail();
    }
  }

  return { supported, reading, notice, toggle };
}
