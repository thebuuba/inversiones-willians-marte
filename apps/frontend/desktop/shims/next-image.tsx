/* eslint-disable @next/next/no-img-element */
import { forwardRef, type CSSProperties, type ImgHTMLAttributes } from 'react';

export type ImageSrc = string | { src: string };

export type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'width' | 'height'> & {
  src: ImageSrc;
  alt: string;
  width?: number | string;
  height?: number | string;
  fill?: boolean;
  unoptimized?: boolean;
  priority?: boolean;
  quality?: number | string;
  placeholder?: string;
  blurDataURL?: string;
  loader?: unknown;
  sizes?: string;
};

const Image = forwardRef<HTMLImageElement, ImageProps>(function Image(props, ref) {
  const { src, alt, width, height, fill = false, className, style, ...rest } = props;

  delete rest.unoptimized;
  delete rest.priority;
  delete rest.quality;
  delete rest.placeholder;
  delete rest.blurDataURL;
  delete rest.loader;
  delete rest.sizes;

  const source = typeof src === 'string' ? src : src.src;
  const fillStyle: CSSProperties = fill
    ? { position: 'absolute', inset: 0, width: '100%', height: '100%' }
    : {};
  const mergedStyle: CSSProperties = { ...fillStyle, ...style };

  return (
    <img
      ref={ref}
      src={source}
      alt={alt}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      className={className}
      style={mergedStyle}
      {...rest}
    />
  );
});

export default Image;
