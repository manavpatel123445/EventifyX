/** The same photo in a small and a big size, so that a phone does not load the big one. */
export function sizesOf(src: string) {
  const own = src.match(/^(.*\/events\/[\w-]+)\.webp$/);
  if (own) return `${own[1]}-480.webp 480w, ${src} 1280w`;
  if (src.includes("res.cloudinary.com") && src.includes("/image/upload/")) return [480, 960, 1280].map((w) => `${src.replace("/image/upload/", `/image/upload/w_${w},c_limit,f_auto,q_auto/`)} ${w}w`).join(", ");
  return undefined;
}

export default function Photo({ src, sizes, className = "", first }: { src: string; sizes: string; className?: string; first?: boolean }) {
  return <img src={src} srcSet={sizesOf(src)} sizes={sizes} alt="" className={className} loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : "auto"} />;
}
