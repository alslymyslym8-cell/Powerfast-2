export type ResourceCategory =
  | 'video'
  | 'audio'
  | 'image'
  | 'document'
  | 'ebook'
  | 'file'
  | 'archive'
  | 'application'
  | 'torrent'
  | 'subtitle'
  | 'live'
  | '3d'
  | 'data'
  | 'scientific'
  | 'geo'
  | 'email'
  | 'technical'
  | 'unknown'
  | 'restricted';

export type EvidenceClass = 'A' | 'B' | 'C' | 'F';

export interface FormatCapabilities {
  canDetect: boolean;
  canPreviewInWeb: boolean;
  canDirectDownload: boolean;
  canStreamRemux: boolean;
  canExtractText: boolean;
  requiresNativeOrExternal: boolean;
}

export interface FormatDefinition {
  id: string;
  label: string;
  category: ResourceCategory;
  extensions: string[];
  mimeTypes: string[];
  container?: string;
  family?: string;
  evidenceClass: EvidenceClass;
  capabilities: FormatCapabilities;
  notes?: string;
}

export interface MagicMatch {
  formatId: string;
  label: string;
  category: ResourceCategory;
  mimeType: string;
  extension: string;
  confidence: number;
  evidenceClass: EvidenceClass;
  signatureName: string;
  detail?: string;
}

export interface IdentificationVerdict {
  formatId: string;
  label: string;
  category: ResourceCategory;
  mimeType: string;
  extension: string;
  confidence: number;
  status: 'verified' | 'identified' | 'probable' | 'ambiguous' | 'unknown';
  conflicts: string[];
  evidenceSources: string[];
  capabilities: FormatCapabilities;
}

const DEFAULT_BINARY_CAPS: FormatCapabilities = {
  canDetect: true,
  canPreviewInWeb: false,
  canDirectDownload: true,
  canStreamRemux: false,
  canExtractText: false,
  requiresNativeOrExternal: false,
};

const STREAM_CAPS: FormatCapabilities = {
  canDetect: true,
  canPreviewInWeb: true,
  canDirectDownload: false,
  canStreamRemux: true,
  canExtractText: false,
  requiresNativeOrExternal: false,
};

export const UNIVERSAL_FORMAT_REGISTRY: FormatDefinition[] = [
  // Video
  {
    id: 'mp4',
    label: 'MP4 Video',
    category: 'video',
    extensions: ['mp4', 'm4v', 'f4v'],
    mimeTypes: ['video/mp4', 'video/x-m4v'],
    container: 'ISOBMFF',
    family: 'video',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: true, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'mkv',
    label: 'Matroska Video',
    category: 'video',
    extensions: ['mkv', 'mka', 'mks'],
    mimeTypes: ['video/x-matroska', 'audio/x-matroska'],
    container: 'EBML',
    family: 'video',
    evidenceClass: 'C',
    capabilities: { canDetect: true, canPreviewInWeb: false, canDirectDownload: true, canStreamRemux: true, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'webm',
    label: 'WebM Video',
    category: 'video',
    extensions: ['webm'],
    mimeTypes: ['video/webm', 'audio/webm'],
    container: 'EBML',
    family: 'video',
    evidenceClass: 'C',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: true, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'mov',
    label: 'QuickTime Movie',
    category: 'video',
    extensions: ['mov', 'qt'],
    mimeTypes: ['video/quicktime'],
    container: 'ISOBMFF/QT',
    family: 'video',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: true, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'avi',
    label: 'AVI Video',
    category: 'video',
    extensions: ['avi', 'divx'],
    mimeTypes: ['video/x-msvideo', 'video/avi'],
    container: 'RIFF',
    family: 'video',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: 'flv',
    label: 'Flash Video',
    category: 'video',
    extensions: ['flv'],
    mimeTypes: ['video/x-flv'],
    container: 'FLV',
    family: 'video',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: 'mpegts',
    label: 'MPEG Transport Stream',
    category: 'video',
    extensions: ['ts', 'mts', 'm2ts', 'mpeg', 'mpg', 'mpe', 'vob', 'm1v', 'm2v'],
    mimeTypes: ['video/mp2t', 'video/mpeg'],
    container: 'MPEG-TS/PS',
    family: 'video',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: false, canDirectDownload: true, canStreamRemux: true, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'wmv',
    label: 'Windows Media / ASF',
    category: 'video',
    extensions: ['wmv', 'asf', 'wma'],
    mimeTypes: ['video/x-ms-wmv', 'video/x-ms-asf', 'audio/x-ms-wma'],
    container: 'ASF',
    family: 'video',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: '3gp',
    label: '3GPP Video',
    category: 'video',
    extensions: ['3gp', '3g2', 'ogv', 'mxf', 'dv', 'rm', 'rmvb', 'ivf', 'nut', 'yuv', 'h264', 'h265', 'hevc', 'av1'],
    mimeTypes: ['video/3gpp', 'video/3gpp2', 'video/ogg', 'application/mxf', 'video/hevc', 'video/av1'],
    family: 'video',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Streaming & Real-Time
  {
    id: 'hls',
    label: 'HLS Playlist',
    category: 'live',
    extensions: ['m3u8', 'm3u'],
    mimeTypes: ['application/vnd.apple.mpegurl', 'application/x-mpegurl', 'audio/mpegurl'],
    container: 'HLS/M3U8',
    family: 'streaming',
    evidenceClass: 'A',
    capabilities: STREAM_CAPS,
  },
  {
    id: 'dash',
    label: 'MPEG-DASH Manifest',
    category: 'live',
    extensions: ['mpd'],
    mimeTypes: ['application/dash+xml'],
    container: 'DASH/CMAF',
    family: 'streaming',
    evidenceClass: 'A',
    capabilities: STREAM_CAPS,
  },
  {
    id: 'smooth',
    label: 'Smooth Streaming / HDS',
    category: 'live',
    extensions: ['ism', 'ismc', 'ismv', 'f4m'],
    mimeTypes: ['application/vnd.ms-sstr+xml', 'application/f4m+xml'],
    family: 'streaming',
    evidenceClass: 'C',
    capabilities: { canDetect: true, canPreviewInWeb: false, canDirectDownload: false, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: true },
  },

  // Audio
  {
    id: 'mp3',
    label: 'MP3 Audio',
    category: 'audio',
    extensions: ['mp3'],
    mimeTypes: ['audio/mpeg', 'audio/mp3'],
    family: 'audio',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'm4a',
    label: 'AAC / M4A Audio',
    category: 'audio',
    extensions: ['m4a', 'm4b', 'm4p', 'aac', 'adts'],
    mimeTypes: ['audio/mp4', 'audio/x-m4a', 'audio/aac'],
    container: 'ISOBMFF/ADTS',
    family: 'audio',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: true, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'flac',
    label: 'FLAC Lossless Audio',
    category: 'audio',
    extensions: ['flac'],
    mimeTypes: ['audio/flac', 'audio/x-flac'],
    family: 'audio',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'ogg',
    label: 'Ogg / Opus Audio',
    category: 'audio',
    extensions: ['ogg', 'oga', 'opus'],
    mimeTypes: ['audio/ogg', 'audio/opus', 'application/ogg'],
    container: 'Ogg',
    family: 'audio',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'wav',
    label: 'WAV / PCM Audio',
    category: 'audio',
    extensions: ['wav', 'wave', 'aiff', 'aif', 'aifc', 'alac', 'amr', 'awb', 'ac3', 'eac3', 'dts', 'au', 'ra', 'ram', 'ape', 'caf', 'midi', 'mid', 'tta', 'wv', 'dsd', 'dsf', 'dff', 'pcm', 'pls', 'xspf'],
    mimeTypes: ['audio/wav', 'audio/x-wav', 'audio/aiff', 'audio/midi', 'audio/ac3', 'audio/amr', 'audio/x-scpls', 'application/xspf+xml'],
    family: 'audio',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Images & Graphics
  {
    id: 'jpeg',
    label: 'JPEG Image',
    category: 'image',
    extensions: ['jpg', 'jpeg', 'jpe', 'jfif'],
    mimeTypes: ['image/jpeg'],
    family: 'image',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'png',
    label: 'PNG Image',
    category: 'image',
    extensions: ['png', 'apng'],
    mimeTypes: ['image/png', 'image/apng'],
    family: 'image',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'webp',
    label: 'WebP Image',
    category: 'image',
    extensions: ['webp'],
    mimeTypes: ['image/webp'],
    container: 'RIFF',
    family: 'image',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'gif',
    label: 'GIF Image',
    category: 'image',
    extensions: ['gif'],
    mimeTypes: ['image/gif'],
    family: 'image',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'avif',
    label: 'AVIF / HEIF Image',
    category: 'image',
    extensions: ['avif', 'heic', 'heif'],
    mimeTypes: ['image/avif', 'image/heic', 'image/heif'],
    container: 'ISOBMFF',
    family: 'image',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },
  {
    id: 'svg',
    label: 'SVG Vector Graphic',
    category: 'image',
    extensions: ['svg', 'svgz'],
    mimeTypes: ['image/svg+xml'],
    family: 'image',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: true, requiresNativeOrExternal: false },
  },
  {
    id: 'tiff',
    label: 'TIFF / RAW / Pro Image',
    category: 'image',
    extensions: ['tif', 'tiff', 'bmp', 'dib', 'ico', 'cur', 'jxl', 'jp2', 'j2k', 'psd', 'psb', 'raw', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2', 'exr', 'hdr', 'tga', 'dds', 'pnm', 'pbm', 'pgm', 'ppm', 'xbm', 'xpm'],
    mimeTypes: ['image/tiff', 'image/bmp', 'image/x-icon', 'image/jxl', 'image/jp2', 'image/vnd.adobe.photoshop', 'image/x-adobe-dng'],
    family: 'image',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Documents & Office
  {
    id: 'pdf',
    label: 'PDF Document',
    category: 'document',
    extensions: ['pdf'],
    mimeTypes: ['application/pdf'],
    family: 'document',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: true, requiresNativeOrExternal: false },
  },
  {
    id: 'office-open',
    label: 'Office Document (OOXML/ODF)',
    category: 'document',
    extensions: ['doc', 'docx', 'docm', 'dot', 'dotx', 'dotm', 'xls', 'xlsx', 'xlsm', 'xlsb', 'xlt', 'xltx', 'ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'pot', 'potx', 'odt', 'ods', 'odp', 'odg', 'odf', 'pages', 'numbers', 'key', 'wps'],
    mimeTypes: [
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.oasis.opendocument.text',
      'application/vnd.oasis.opendocument.spreadsheet',
      'application/vnd.oasis.opendocument.presentation',
    ],
    family: 'document',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: 'text-doc',
    label: 'Text / Markdown / RTF / TeX',
    category: 'document',
    extensions: ['txt', 'md', 'markdown', 'rtf', 'tex', 'latex', 'xps', 'oxps', 'ps', 'eps'],
    mimeTypes: ['text/plain', 'text/markdown', 'application/rtf', 'application/postscript', 'application/oxps'],
    family: 'document',
    evidenceClass: 'C',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: true, requiresNativeOrExternal: false },
  },
  {
    id: 'html',
    label: 'HTML Document',
    category: 'document',
    extensions: ['html', 'htm', 'xhtml'],
    mimeTypes: ['text/html', 'application/xhtml+xml'],
    family: 'document',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: false, canExtractText: true, requiresNativeOrExternal: false },
  },

  // Ebooks & Publications
  {
    id: 'epub',
    label: 'EPUB Ebook',
    category: 'ebook',
    extensions: ['epub', 'epub3'],
    mimeTypes: ['application/epub+zip'],
    container: 'ZIP/EPUB',
    family: 'ebook',
    evidenceClass: 'A',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: 'ebook-other',
    label: 'Ebook / Comic / Publication',
    category: 'ebook',
    extensions: ['mobi', 'azw', 'azw3', 'kfx', 'fb2', 'djvu', 'djv', 'chm', 'lit', 'pdb', 'prc', 'cbz', 'cbr', 'cb7', 'cbt', 'daisy', 'opf', 'ncx'],
    mimeTypes: ['application/x-mobipocket-ebook', 'image/vnd.djvu', 'application/vnd.comicbook+zip', 'application/vnd.comicbook-rar'],
    family: 'ebook',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Archives
  {
    id: 'zip',
    label: 'ZIP Archive',
    category: 'archive',
    extensions: ['zip', 'zipx'],
    mimeTypes: ['application/zip', 'application/x-zip-compressed'],
    container: 'ZIP',
    family: 'archive',
    evidenceClass: 'A',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: 'rar',
    label: 'RAR Archive',
    category: 'archive',
    extensions: ['rar'],
    mimeTypes: ['application/vnd.rar', 'application/x-rar-compressed'],
    container: 'RAR',
    family: 'archive',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: '7z',
    label: '7-Zip / Compressed Archive',
    category: 'archive',
    extensions: ['7z', 'tar', 'gz', 'tgz', 'bz', 'bz2', 'tbz', 'tbz2', 'xz', 'txz', 'zst', 'tzst', 'lz', 'lzma', 'lz4', 'lzh', 'lha', 'cab', 'arj', 'ace', 'iso', 'img', 'cpio', 'ar', 'wim', 'swm', 'esd', 'z', 'uue'],
    mimeTypes: ['application/x-7z-compressed', 'application/gzip', 'application/x-tar', 'application/x-bzip2', 'application/x-xz', 'application/zstd', 'application/x-iso9660-image'],
    family: 'archive',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Applications & Executables
  {
    id: 'apk',
    label: 'Android Package (APK/AAB)',
    category: 'application',
    extensions: ['apk', 'xapk', 'apks', 'aab', 'apkm', 'obb', 'dex'],
    mimeTypes: ['application/vnd.android.package-archive'],
    container: 'ZIP',
    family: 'application',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
    notes: 'Never auto-executed inside PowerFast.',
  },
  {
    id: 'exe',
    label: 'Executable / Package',
    category: 'application',
    extensions: ['ipa', 'exe', 'msi', 'msix', 'appx', 'appxbundle', 'msixbundle', 'dll', 'so', 'dylib', 'jar', 'war', 'ear', 'bin', 'elf', 'appimage', 'deb', 'rpm', 'pkg', 'dmg', 'crx', 'xpi'],
    mimeTypes: ['application/x-msdownload', 'application/x-msi', 'application/x-elf', 'application/java-archive', 'application/x-debian-package', 'application/x-apple-diskimage'],
    family: 'application',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: 'wasm',
    label: 'WebAssembly Module',
    category: 'application',
    extensions: ['wasm'],
    mimeTypes: ['application/wasm'],
    family: 'application',
    evidenceClass: 'A',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Torrents & Distributed
  {
    id: 'torrent',
    label: 'BitTorrent Metadata',
    category: 'torrent',
    extensions: ['torrent'],
    mimeTypes: ['application/x-bittorrent'],
    family: 'torrent',
    evidenceClass: 'A',
    capabilities: { canDetect: true, canPreviewInWeb: false, canDirectDownload: true, canStreamRemux: false, canExtractText: false, requiresNativeOrExternal: false },
  },

  // Subtitles & Timed Text
  {
    id: 'subtitle',
    label: 'Subtitle / Timed Text',
    category: 'subtitle',
    extensions: ['srt', 'vtt', 'webvtt', 'ass', 'ssa', 'ttml', 'dfxp', 'imsc', 'scc', 'sub', 'idx', 'smi', 'sami', 'lrc', 'stl', 'sbv', 'sbt', 'usf', 'sup', 'pgs'],
    mimeTypes: ['text/vtt', 'application/x-subrip', 'application/ttml+xml', 'text/x-ssa'],
    family: 'subtitle',
    evidenceClass: 'C',
    capabilities: { canDetect: true, canPreviewInWeb: true, canDirectDownload: true, canStreamRemux: true, canExtractText: true, requiresNativeOrExternal: false },
  },

  // Data & Databases
  {
    id: 'data',
    label: 'Structured Data / Database',
    category: 'data',
    extensions: ['csv', 'tsv', 'json', 'jsonl', 'ndjson', 'xml', 'yaml', 'yml', 'toml', 'sql', 'sqlite', 'sqlite3', 'db', 'mdb', 'accdb', 'parquet', 'avro', 'orc', 'feather', 'arrow', 'bson', 'cbor', 'msgpack', 'protobuf', 'hdf5', 'h5', 'netcdf', 'mat', 'npy', 'npz', 'fits'],
    mimeTypes: ['application/json', 'text/csv', 'text/tab-separated-values', 'application/x-sqlite3', 'application/vnd.apache.parquet'],
    family: 'data',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Scientific & Medical
  {
    id: 'scientific',
    label: 'Scientific / Medical Format',
    category: 'scientific',
    extensions: ['dcm', 'dicom', 'nii', 'nrrd', 'mha', 'mhd', 'fasta', 'fastq', 'bam', 'sam', 'cif', 'sdf', 'mol', 'mol2'],
    mimeTypes: ['application/dicom'],
    family: 'scientific',
    evidenceClass: 'C',
    capabilities: { ...DEFAULT_BINARY_CAPS, requiresNativeOrExternal: true },
  },

  // 3D, CAD & Interactive
  {
    id: '3d',
    label: '3D / CAD Asset',
    category: '3d',
    extensions: ['gltf', 'glb', 'obj', 'fbx', 'ply', 'dae', '3ds', 'usd', 'usda', 'usdc', 'usdz', 'step', 'stp', 'iges', 'igs', 'dwg', 'dxf', 'blend', 'ifc', 'vrml', 'x3d'],
    mimeTypes: ['model/gltf-binary', 'model/gltf+json', 'model/vnd.usdz+zip', 'model/obj', 'model/stl'],
    family: '3d',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Geographic
  {
    id: 'geo',
    label: 'Geographic / Map Dataset',
    category: 'geo',
    extensions: ['kml', 'kmz', 'gpx', 'geojson', 'shp', 'shx', 'dbf', 'gpkg', 'mbtiles', 'pmtiles', 'mvt', 'pbf'],
    mimeTypes: ['application/vnd.google-earth.kml+xml', 'application/gpx+xml', 'application/geo+json', 'application/geopackage+sqlite3'],
    family: 'geo',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Email, Calendar & Contacts
  {
    id: 'email',
    label: 'Email / Calendar / Contact',
    category: 'email',
    extensions: ['eml', 'msg', 'mbox', 'pst', 'ost', 'ics', 'vcs', 'vcf'],
    mimeTypes: ['message/rfc822', 'text/calendar', 'text/vcard'],
    family: 'email',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },

  // Technical web/source & fonts (hidden by default in Explorer; shown in Expert mode)
  {
    id: 'font',
    label: 'Web Font',
    category: 'technical',
    extensions: ['ttf', 'otf', 'woff', 'woff2', 'eot', 'ttc', 'otc', 'pfb', 'pfa', 'fon', 'bdf', 'pcf'],
    mimeTypes: ['font/woff2', 'font/woff', 'font/ttf', 'font/otf', 'application/vnd.ms-fontobject'],
    family: 'font',
    evidenceClass: 'A',
    capabilities: DEFAULT_BINARY_CAPS,
  },
  {
    id: 'technical',
    label: 'Script / Style / Technical Asset',
    category: 'technical',
    extensions: ['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'css', 'scss', 'sass', 'less', 'map', 'webmanifest', 'har', 'rss', 'atom', 'rdf', 'ini', 'conf'],
    mimeTypes: ['text/javascript', 'application/javascript', 'text/css', 'application/rss+xml', 'application/atom+xml'],
    family: 'web',
    evidenceClass: 'C',
    capabilities: DEFAULT_BINARY_CAPS,
  },
];

function startsWithBytes(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[offset + i] !== sig[i]) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return '';
  let out = '';
  for (let i = offset; i < offset + length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Real deterministic binary magic-byte detector (safe on bounded <=8 KB header buffers).
 */
export function detectMagicBytes(bytes: Uint8Array): MagicMatch | null {
  if (!bytes || bytes.length === 0) return null;

  // PDF: %PDF-
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    const version = asciiAt(bytes, 5, 3).replace(/[^0-9.]/g, '');
    return {
      formatId: 'pdf',
      label: version ? `PDF ${version}` : 'PDF Document',
      category: 'document',
      mimeType: 'application/pdf',
      extension: 'pdf',
      confidence: 0.99,
      evidenceClass: 'A',
      signatureName: 'pdf-header',
      detail: version ? `PDF specification ${version}` : undefined,
    };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { formatId: 'png', label: 'PNG Image', category: 'image', mimeType: 'image/png', extension: 'png', confidence: 0.99, evidenceClass: 'A', signatureName: 'png-sig' };
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { formatId: 'jpeg', label: 'JPEG Image', category: 'image', mimeType: 'image/jpeg', extension: 'jpg', confidence: 0.98, evidenceClass: 'A', signatureName: 'jpeg-soi' };
  }

  // GIF: GIF87a / GIF89a
  const head6 = asciiAt(bytes, 0, 6);
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return { formatId: 'gif', label: 'GIF Image', category: 'image', mimeType: 'image/gif', extension: 'gif', confidence: 0.99, evidenceClass: 'A', signatureName: 'gif-header', detail: head6 };
  }

  // RIFF containers: WEBP, WAVE, AVI
  if (asciiAt(bytes, 0, 4) === 'RIFF' && bytes.length >= 12) {
    const form = asciiAt(bytes, 8, 4);
    if (form === 'WEBP') return { formatId: 'webp', label: 'WebP Image', category: 'image', mimeType: 'image/webp', extension: 'webp', confidence: 0.99, evidenceClass: 'A', signatureName: 'riff-webp' };
    if (form === 'WAVE') return { formatId: 'wav', label: 'WAV Audio', category: 'audio', mimeType: 'audio/wav', extension: 'wav', confidence: 0.99, evidenceClass: 'C', signatureName: 'riff-wave' };
    if (form === 'AVI ') return { formatId: 'avi', label: 'AVI Video', category: 'video', mimeType: 'video/x-msvideo', extension: 'avi', confidence: 0.99, evidenceClass: 'C', signatureName: 'riff-avi' };
  }

  // ISOBMFF ftyp box: MP4 / M4A / MOV / AVIF / HEIC
  if (bytes.length >= 12 && asciiAt(bytes, 4, 4) === 'ftyp') {
    const brand = asciiAt(bytes, 8, 4).toLowerCase();
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1' || brand === 'heic' || brand === 'heix') {
      const isAvif = brand.startsWith('avi');
      return {
        formatId: 'avif',
        label: isAvif ? 'AVIF Image' : 'HEIF/HEIC Image',
        category: 'image',
        mimeType: isAvif ? 'image/avif' : 'image/heif',
        extension: isAvif ? 'avif' : 'heic',
        confidence: 0.98,
        evidenceClass: 'A',
        signatureName: `ftyp-${brand}`,
      };
    }
    if (brand === 'm4a ' || brand === 'm4b ' || brand === 'm4p ') {
      return { formatId: 'm4a', label: 'M4A/AAC Audio', category: 'audio', mimeType: 'audio/mp4', extension: brand.trim(), confidence: 0.97, evidenceClass: 'A', signatureName: `ftyp-${brand.trim()}` };
    }
    if (brand === 'qt  ') {
      return { formatId: 'mov', label: 'QuickTime MOV', category: 'video', mimeType: 'video/quicktime', extension: 'mov', confidence: 0.98, evidenceClass: 'A', signatureName: 'ftyp-qt' };
    }
    return { formatId: 'mp4', label: 'MP4 Video', category: 'video', mimeType: 'video/mp4', extension: 'mp4', confidence: 0.97, evidenceClass: 'A', signatureName: `ftyp-${brand.trim() || 'isom'}` };
  }

  // EBML: MKV / WebM
  if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    const peek = asciiAt(bytes, 0, Math.min(bytes.length, 64)).toLowerCase();
    const isWebm = peek.includes('webm');
    return {
      formatId: isWebm ? 'webm' : 'mkv',
      label: isWebm ? 'WebM Media' : 'Matroska (MKV)',
      category: 'video',
      mimeType: isWebm ? 'video/webm' : 'video/x-matroska',
      extension: isWebm ? 'webm' : 'mkv',
      confidence: isWebm ? 0.98 : 0.95,
      evidenceClass: 'C',
      signatureName: 'ebml-header',
    };
  }

  // FLAC
  if (asciiAt(bytes, 0, 4) === 'fLaC') {
    return { formatId: 'flac', label: 'FLAC Audio', category: 'audio', mimeType: 'audio/flac', extension: 'flac', confidence: 0.99, evidenceClass: 'A', signatureName: 'flac-sig' };
  }

  // Ogg
  if (asciiAt(bytes, 0, 4) === 'OggS') {
    const peek = asciiAt(bytes, 0, Math.min(bytes.length, 64));
    const isOpus = peek.includes('OpusHead');
    return { formatId: 'ogg', label: isOpus ? 'Opus Audio (Ogg)' : 'Ogg Container', category: 'audio', mimeType: isOpus ? 'audio/opus' : 'audio/ogg', extension: isOpus ? 'opus' : 'ogg', confidence: 0.98, evidenceClass: 'A', signatureName: 'oggs-sig' };
  }

  // MP3 (ID3v2 or MPEG frame sync)
  if (asciiAt(bytes, 0, 3) === 'ID3' || (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    return { formatId: 'mp3', label: 'MP3 Audio', category: 'audio', mimeType: 'audio/mpeg', extension: 'mp3', confidence: asciiAt(bytes, 0, 3) === 'ID3' ? 0.97 : 0.8, evidenceClass: 'C', signatureName: asciiAt(bytes, 0, 3) === 'ID3' ? 'id3v2' : 'mpeg-sync' };
  }

  // ZIP / OOXML / ODF / EPUB / APK (inspect local filename peek in first 8 KB)
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06])) {
    const peek = asciiAt(bytes, 0, Math.min(bytes.length, 4096));
    if (peek.includes('application/epub+zip')) {
      return { formatId: 'epub', label: 'EPUB Ebook', category: 'ebook', mimeType: 'application/epub+zip', extension: 'epub', confidence: 0.98, evidenceClass: 'A', signatureName: 'zip-epub-mimetype' };
    }
    if (peek.includes('AndroidManifest.xml') || peek.includes('classes.dex')) {
      return { formatId: 'apk', label: 'Android APK', category: 'application', mimeType: 'application/vnd.android.package-archive', extension: 'apk', confidence: 0.96, evidenceClass: 'C', signatureName: 'zip-apk' };
    }
    if (peek.includes('word/')) {
      return { formatId: 'office-open', label: 'DOCX Document', category: 'document', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: 'docx', confidence: 0.94, evidenceClass: 'C', signatureName: 'zip-ooxml-word' };
    }
    if (peek.includes('xl/')) {
      return { formatId: 'office-open', label: 'XLSX Spreadsheet', category: 'document', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx', confidence: 0.94, evidenceClass: 'C', signatureName: 'zip-ooxml-xl' };
    }
    if (peek.includes('ppt/')) {
      return { formatId: 'office-open', label: 'PPTX Presentation', category: 'document', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', extension: 'pptx', confidence: 0.94, evidenceClass: 'C', signatureName: 'zip-ooxml-ppt' };
    }
    return { formatId: 'zip', label: 'ZIP Archive', category: 'archive', mimeType: 'application/zip', extension: 'zip', confidence: 0.95, evidenceClass: 'A', signatureName: 'zip-pk' };
  }

  // RAR5 / RAR4
  if (startsWithBytes(bytes, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00])) {
    return { formatId: 'rar', label: 'RAR5 Archive', category: 'archive', mimeType: 'application/vnd.rar', extension: 'rar', confidence: 0.99, evidenceClass: 'C', signatureName: 'rar5-sig' };
  }
  if (startsWithBytes(bytes, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00])) {
    return { formatId: 'rar', label: 'RAR4 Archive', category: 'archive', mimeType: 'application/x-rar-compressed', extension: 'rar', confidence: 0.99, evidenceClass: 'C', signatureName: 'rar4-sig' };
  }

  // 7-Zip
  if (startsWithBytes(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) {
    return { formatId: '7z', label: '7-Zip Archive', category: 'archive', mimeType: 'application/x-7z-compressed', extension: '7z', confidence: 0.99, evidenceClass: 'C', signatureName: '7z-sig' };
  }

  // GZIP
  if (startsWithBytes(bytes, [0x1f, 0x8b, 0x08])) {
    return { formatId: '7z', label: 'GZIP Archive', category: 'archive', mimeType: 'application/gzip', extension: 'gz', confidence: 0.97, evidenceClass: 'A', signatureName: 'gzip-rfc1952' };
  }

  // WebAssembly: \0asm
  if (startsWithBytes(bytes, [0x00, 0x61, 0x73, 0x6d])) {
    return { formatId: 'wasm', label: 'WebAssembly Module', category: 'application', mimeType: 'application/wasm', extension: 'wasm', confidence: 0.99, evidenceClass: 'A', signatureName: 'wasm-magic' };
  }

  // SQLite 3
  if (asciiAt(bytes, 0, 15) === 'SQLite format 3') {
    return { formatId: 'data', label: 'SQLite 3 Database', category: 'data', mimeType: 'application/x-sqlite3', extension: 'sqlite', confidence: 0.99, evidenceClass: 'A', signatureName: 'sqlite3-header' };
  }

  // ELF / PE
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return { formatId: 'exe', label: 'ELF Executable', category: 'application', mimeType: 'application/x-elf', extension: 'elf', confidence: 0.99, evidenceClass: 'C', signatureName: 'elf-magic' };
  }
  if (startsWithBytes(bytes, [0x4d, 0x5a])) {
    return { formatId: 'exe', label: 'Windows PE (EXE/DLL)', category: 'application', mimeType: 'application/x-msdownload', extension: 'exe', confidence: 0.92, evidenceClass: 'C', signatureName: 'pe-mz' };
  }

  // WOFF2 / WOFF
  if (asciiAt(bytes, 0, 4) === 'wOF2') {
    return { formatId: 'font', label: 'WOFF2 Font', category: 'technical', mimeType: 'font/woff2', extension: 'woff2', confidence: 0.99, evidenceClass: 'A', signatureName: 'woff2-sig' };
  }
  if (asciiAt(bytes, 0, 4) === 'wOFF') {
    return { formatId: 'font', label: 'WOFF Font', category: 'technical', mimeType: 'font/woff', extension: 'woff', confidence: 0.99, evidenceClass: 'A', signatureName: 'woff-sig' };
  }

  // GLB (3D)
  if (asciiAt(bytes, 0, 4) === 'glTF') {
    return { formatId: '3d', label: 'GLB 3D Model', category: '3d', mimeType: 'model/gltf-binary', extension: 'glb', confidence: 0.98, evidenceClass: 'A', signatureName: 'glb-magic' };
  }

  // DICOM (128-byte preamble + DICM)
  if (bytes.length >= 132 && asciiAt(bytes, 128, 4) === 'DICM') {
    return { formatId: 'scientific', label: 'DICOM Medical Image', category: 'scientific', mimeType: 'application/dicom', extension: 'dcm', confidence: 0.99, evidenceClass: 'A', signatureName: 'dicom-preamble' };
  }

  // Text-based manifests/subtitles/HTML
  const textHead = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(bytes.length, 512))).trimStart();
  if (textHead.startsWith('#EXTM3U')) {
    return { formatId: 'hls', label: 'HLS Playlist (M3U8)', category: 'live', mimeType: 'application/vnd.apple.mpegurl', extension: 'm3u8', confidence: 0.98, evidenceClass: 'A', signatureName: 'extm3u' };
  }
  if (/^WEBVTT\b/i.test(textHead)) {
    return { formatId: 'subtitle', label: 'WebVTT Subtitles', category: 'subtitle', mimeType: 'text/vtt', extension: 'vtt', confidence: 0.98, evidenceClass: 'A', signatureName: 'webvtt-sig' };
  }
  if (/<MPD\b/i.test(textHead)) {
    return { formatId: 'dash', label: 'MPEG-DASH Manifest', category: 'live', mimeType: 'application/dash+xml', extension: 'mpd', confidence: 0.96, evidenceClass: 'A', signatureName: 'dash-mpd' };
  }
  if (/^<!doctype\s+html|^<html\b/i.test(textHead)) {
    return { formatId: 'html', label: 'HTML Page', category: 'document', mimeType: 'text/html', extension: 'html', confidence: 0.95, evidenceClass: 'A', signatureName: 'html-doctype' };
  }
  if (/^<svg\b|^<\?xml[\s\S]{0,120}<svg\b/i.test(textHead)) {
    return { formatId: 'svg', label: 'SVG Vector Image', category: 'image', mimeType: 'image/svg+xml', extension: 'svg', confidence: 0.95, evidenceClass: 'A', signatureName: 'svg-xml' };
  }

  return null;
}

export function extractExtension(urlOrName: string): string {
  const clean = urlOrName.split(/[?#]/)[0].trim();
  const base = clean.split('/').pop() ?? '';
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function lookupByExtension(ext: string): FormatDefinition | null {
  const norm = ext.toLowerCase().replace(/^\./, '');
  if (!norm) return null;
  return UNIVERSAL_FORMAT_REGISTRY.find((f) => f.extensions.includes(norm)) ?? null;
}

export function lookupByMime(rawMime: string): FormatDefinition | null {
  const mime = rawMime.split(';')[0].trim().toLowerCase();
  if (!mime || mime === 'application/octet-stream') return null;
  return UNIVERSAL_FORMAT_REGISTRY.find((f) => f.mimeTypes.includes(mime)) ?? null;
}

/**
 * Multi-evidence resource identifier combining binary signature, MIME, and URL extension.
 * Surfaces conflicts honestly (e.g. an HTML login/captive-portal page pretending to be .mp4).
 */
export function identifyResourceMultiEvidence(input: {
  url: string;
  fileName?: string;
  declaredMime?: string;
  magicBytes?: Uint8Array;
}): IdentificationVerdict {
  const ext = extractExtension(input.fileName || input.url);
  const byExt = lookupByExtension(ext);
  const byMime = input.declaredMime ? lookupByMime(input.declaredMime) : null;
  const magic = input.magicBytes ? detectMagicBytes(input.magicBytes) : null;
  const evidenceSources: string[] = [];
  const conflicts: string[] = [];

  if (magic) evidenceSources.push(`magic:${magic.signatureName}`);
  if (byMime) evidenceSources.push(`mime:${input.declaredMime!.split(';')[0].trim().toLowerCase()}`);
  if (byExt) evidenceSources.push(`ext:.${ext}`);

  if (magic) {
    if (byExt && byExt.id !== magic.formatId && byExt.category !== magic.category) {
      conflicts.push(`Extension .${ext} (${byExt.label}) conflicts with content bytes (${magic.label}).`);
    }
    if (byMime && byMime.id !== magic.formatId && byMime.category !== magic.category) {
      conflicts.push(`MIME ${input.declaredMime} conflicts with content bytes (${magic.label}).`);
    }
    const def = UNIVERSAL_FORMAT_REGISTRY.find((f) => f.id === magic.formatId);
    return {
      formatId: magic.formatId,
      label: magic.label,
      category: magic.category,
      mimeType: magic.mimeType,
      extension: magic.extension,
      confidence: Math.round(magic.confidence * 100),
      status: conflicts.length > 0 ? 'ambiguous' : 'verified',
      conflicts,
      evidenceSources,
      capabilities: def?.capabilities ?? DEFAULT_BINARY_CAPS,
    };
  }

  if (byMime && byExt) {
    if (byMime.id !== byExt.id && byMime.category !== byExt.category) {
      conflicts.push(`Extension .${ext} (${byExt.label}) disagrees with MIME (${byMime.label}).`);
      return {
        formatId: byMime.id,
        label: byMime.label,
        category: byMime.category,
        mimeType: input.declaredMime!.split(';')[0].trim().toLowerCase(),
        extension: ext || byMime.extensions[0],
        confidence: 62,
        status: 'ambiguous',
        conflicts,
        evidenceSources,
        capabilities: byMime.capabilities,
      };
    }
    return {
      formatId: byMime.id,
      label: byMime.label,
      category: byMime.category,
      mimeType: input.declaredMime!.split(';')[0].trim().toLowerCase(),
      extension: ext || byMime.extensions[0],
      confidence: 88,
      status: 'identified',
      conflicts,
      evidenceSources,
      capabilities: byMime.capabilities,
    };
  }

  if (byMime) {
    return {
      formatId: byMime.id,
      label: byMime.label,
      category: byMime.category,
      mimeType: input.declaredMime!.split(';')[0].trim().toLowerCase(),
      extension: byMime.extensions[0],
      confidence: 78,
      status: 'probable',
      conflicts,
      evidenceSources,
      capabilities: byMime.capabilities,
    };
  }

  if (byExt) {
    return {
      formatId: byExt.id,
      label: byExt.label,
      category: byExt.category,
      mimeType: byExt.mimeTypes[0] ?? 'application/octet-stream',
      extension: ext,
      confidence: 70,
      status: 'probable',
      conflicts,
      evidenceSources,
      capabilities: byExt.capabilities,
    };
  }

  return {
    formatId: 'unknown',
    label: 'Unknown Binary / Resource',
    category: 'unknown',
    mimeType: input.declaredMime?.split(';')[0].trim().toLowerCase() || 'application/octet-stream',
    extension: ext,
    confidence: 20,
    status: 'unknown',
    conflicts,
    evidenceSources: evidenceSources.length > 0 ? evidenceSources : ['none'],
    capabilities: DEFAULT_BINARY_CAPS,
  };
}
