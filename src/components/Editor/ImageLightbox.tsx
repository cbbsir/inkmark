import React, { useCallback, useEffect, useState } from "react";
import { RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

export const IMAGE_LIGHTBOX_EVENT = "inkmark-open-lightbox";

export interface ImageLightboxDetail {
  src: string;
  rawSrc?: string;
  alt?: string;
  title?: string;
}

export interface ImageLightboxProps {
  image: ImageLightboxDetail | null;
  onClose: () => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

export const ImageLightbox: React.FC<ImageLightboxProps> = ({ image, onClose }) => {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (image) {
      setZoom(1);
    }
  }, [image]);

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(1);
  }, []);

  useEffect(() => {
    if (!image) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomIn();
      } else if (e.key === "-") {
        e.preventDefault();
        zoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        resetZoom();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [image, onClose, zoomIn, zoomOut, resetZoom]);

  if (!image) return null;

  const captionPrimary = image.alt || image.title || "";
  const captionSecondary = image.rawSrc && image.rawSrc !== captionPrimary ? image.rawSrc : "";

  return (
    <div
      className="inkmark-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      onClick={onClose}
      onWheel={(e) => {
        e.preventDefault();
        if (e.deltaY < 0) {
          zoomIn();
        } else if (e.deltaY > 0) {
          zoomOut();
        }
      }}
    >
      <div
        className="inkmark-lightbox-toolbar"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="inkmark-lightbox-btn"
          title="缩小 (-)"
          aria-label="缩小"
          onClick={zoomOut}
          disabled={zoom <= MIN_ZOOM}
        >
          <ZoomOut size={16} />
        </button>
        <span className="inkmark-lightbox-zoom-label">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="inkmark-lightbox-btn"
          title="放大 (+)"
          aria-label="放大"
          onClick={zoomIn}
          disabled={zoom >= MAX_ZOOM}
        >
          <ZoomIn size={16} />
        </button>
        <button
          type="button"
          className="inkmark-lightbox-btn"
          title="重置缩放 (0)"
          aria-label="重置缩放"
          onClick={resetZoom}
        >
          <RotateCcw size={15} />
        </button>
        <span className="inkmark-lightbox-sep" aria-hidden="true" />
        <button
          type="button"
          className="inkmark-lightbox-btn"
          title="关闭 (Esc)"
          aria-label="关闭"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>

      <div className="inkmark-lightbox-stage">
        <img
          src={image.src}
          alt={image.alt ?? ""}
          className="inkmark-lightbox-img"
          style={{ transform: `scale(${zoom})` }}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setZoom((z) => (z === 1 ? 2 : 1));
          }}
          draggable={false}
        />
      </div>

      {(captionPrimary || captionSecondary) && (
        <div
          className="inkmark-lightbox-caption"
          onClick={(e) => e.stopPropagation()}
        >
          {captionPrimary && <span className="inkmark-lightbox-alt">{captionPrimary}</span>}
          {captionSecondary && <span className="inkmark-lightbox-src">{captionSecondary}</span>}
        </div>
      )}
    </div>
  );
};
