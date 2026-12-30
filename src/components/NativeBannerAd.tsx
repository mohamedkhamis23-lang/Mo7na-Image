import React, { useEffect, useRef } from 'react';

const NATIVE_BANNER_CONTAINER_ID = 'container-a706de90333e295ba90bfe54b8cb4dd4';
const NATIVE_BANNER_SCRIPT_SRC = 'https://carwheelcn.com/21/a706de90333e295ba90bfe54b8cb4dd4';

interface NativeBannerAdProps {
  className?: string;
}

export const NativeBannerAd: React.FC<NativeBannerAdProps> = ({ className = '' }) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    const container = wrapper.querySelector<HTMLDivElement>(`#${NATIVE_BANNER_CONTAINER_ID}`);
    if (container) {
      container.innerHTML = '';
    }

    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');
    script.src = NATIVE_BANNER_SCRIPT_SRC;

    if (container) {
      wrapper.insertBefore(script, container);
    } else {
      wrapper.appendChild(script);
    }

    return () => {
      if (script.parentNode === wrapper) {
        wrapper.removeChild(script);
      }
      if (container) {
        container.innerHTML = '';
      }
    };
  }, []);

  return (
    <div
      ref={wrapperRef}
      className={`w-full overflow-hidden ${className}`.trim()}
      aria-label="إعلان"
    >
      <div id={NATIVE_BANNER_CONTAINER_ID} />
    </div>
  );
};
