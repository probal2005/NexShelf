export const PRIMARY_BOOK_FORMATS = [
  '.txt',
  '.md',
  '.csv',
  '.docx',
  '.doc',
  '.odt',
  '.rtf',
  '.pages',
  '.pdf',
  '.epub',
  '.html',
  '.htm',
  '.xml',
  '.json',
  '.tex',
] as const;

export const ADDITIONAL_BOOK_FORMATS = [
  '.tsv',
  '.mdx',
  '.markdown',
  '.rst',
  '.org',
  '.xhtml',
  '.fb2',
  '.opml',
  '.yaml',
  '.yml',
  '.log',
  '.srt',
  '.vtt',
  '.latex',
  '.ini',
  '.toml',
] as const;

export const SUPPORTED_UPLOAD_EXTENSIONS = [
  ...PRIMARY_BOOK_FORMATS,
  ...ADDITIONAL_BOOK_FORMATS,
] as const;

export const UPLOAD_FILE_ACCEPT = [
  ...SUPPORTED_UPLOAD_EXTENSIONS,
  'text/*',
  'application/pdf',
  'application/epub+zip',
  'application/rtf',
  'text/rtf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.apple.pages',
  'application/json',
  'application/xml',
  'text/xml',
  'application/x-tex',
].join(',');
