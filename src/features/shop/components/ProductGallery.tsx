'use client';

import { useState } from 'react';
import Image from 'next/image';
import { FaChevronLeft, FaChevronRight } from 'react-icons/fa';
import styles from './ProductDetailsView.module.css';

interface Props {
  images: readonly string[];
  alt: string;
  labels: {
    previous: string;
    next: string;
    /** Ex. « Afficher l'image {index} » : {index} est remplacé par le numéro */
    showImage: string;
  };
}

export default function ProductGallery({ images, alt, labels }: Props) {
  const [index, setIndex] = useState(0);
  const count = images.length;
  const hasMany = count > 1;

  const go = (delta: number) => setIndex((i) => (i + delta + count) % count);

  return (
    <div className={styles.gallery}>
      <div className={styles.imageContainer}>
        <Image
          key={images[index]}
          src={images[index]}
          alt={hasMany ? `${alt} (${index + 1}/${count})` : alt}
          fill
          priority={index === 0}
          sizes="(max-width: 760px) 100vw, 50vw"
          style={{ objectFit: 'contain' }}
        />

        {hasMany && (
          <>
            <button
              type="button"
              className={`${styles.galleryArrow} ${styles.galleryArrowLeft}`}
              onClick={() => go(-1)}
              aria-label={labels.previous}
            >
              <FaChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`${styles.galleryArrow} ${styles.galleryArrowRight}`}
              onClick={() => go(1)}
              aria-label={labels.next}
            >
              <FaChevronRight aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {hasMany && (
        <ul className={styles.thumbnails}>
          {images.map((src, i) => (
            <li key={src}>
              <button
                type="button"
                className={`${styles.thumbnail} ${i === index ? styles.thumbnailActive : ''}`}
                onClick={() => setIndex(i)}
                aria-label={labels.showImage.replace('{index}', String(i + 1))}
                aria-current={i === index ? 'true' : undefined}
              >
                <Image src={src} alt="" fill sizes="80px" style={{ objectFit: 'contain' }} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}