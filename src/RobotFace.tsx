import './RobotFace.css';
import { useEffect, useRef, useState } from 'react';

const DEBUG = false;

/** Compact, reusable version of the supplied Robot Face Animator for assistant status. */
export default function RobotFace({ state = 'idle', size = 36, label = 'Cinder', loading = 'off', loadingReason = 'timer' }) {
  const dotsPreview = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('face') === 'dots';
  const [resolvedLoading, setResolvedLoading] = useState(loading);
  const [previewLoading, setPreviewLoading] = useState(false);
  const bootTimer = useRef<number | null>(null);
  const previewTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!dotsPreview) return undefined;
    previewTimer.current = window.setInterval(() => setPreviewLoading((active) => !active), 3000);
    return () => { if (previewTimer.current !== null) window.clearInterval(previewTimer.current); previewTimer.current = null; };
  }, [dotsPreview]);
  useEffect(() => {
    const onUnload = () => {
      if (bootTimer.current !== null) window.clearTimeout(bootTimer.current);
      if (previewTimer.current !== null) window.clearInterval(previewTimer.current);
      bootTimer.current = null;
      previewTimer.current = null;
    };
    window.addEventListener('beforeunload', onUnload, { once: true });
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);
  useEffect(() => {
    if (bootTimer.current !== null) window.clearTimeout(bootTimer.current);
    bootTimer.current = null;
    if (loading === 'off') {
      if (resolvedLoading === 'on' || resolvedLoading === 'boot' || resolvedLoading === 'out') {
        setResolvedLoading('out');
        bootTimer.current = window.setTimeout(() => {
          bootTimer.current = null;
          setResolvedLoading('off');
        }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 200);
      } else setResolvedLoading('off');
      return () => {
        if (bootTimer.current !== null) window.clearTimeout(bootTimer.current);
        bootTimer.current = null;
      };
    }
    if (loading === 'boot' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setResolvedLoading('boot');
      bootTimer.current = window.setTimeout(() => {
        bootTimer.current = null;
        setResolvedLoading('on');
      }, 1500);
    } else setResolvedLoading('on');
    return () => {
      if (bootTimer.current !== null) window.clearTimeout(bootTimer.current);
      bootTimer.current = null;
    };
  }, [loading]);
  useEffect(() => {
    if (['idle', 'focus', 'happy'].includes(state) || resolvedLoading !== 'boot') return;
    if (bootTimer.current !== null) window.clearTimeout(bootTimer.current);
    bootTimer.current = null;
    setResolvedLoading('on');
  }, [state, resolvedLoading]);
  const visibleLoading = dotsPreview ? (previewLoading ? 'on' : 'off') : resolvedLoading;
  useEffect(() => {
    if (DEBUG) console.log('[robot] dots ->', visibleLoading === 'off' ? 'off' : 'on', dotsPreview ? '?face=dots preview' : loadingReason);
  }, [visibleLoading, dotsPreview, loadingReason]);
  return (
    <svg
      className={`ft-robot-face rf-loading-${visibleLoading}`}
      data-state={state}
      width={size}
      height={size}
      viewBox="0 0 96 96"
      role="img"
      aria-label={`${label} ${state}`}
    >
      <rect className="ft-robot-shell" x="5" y="4" width="86" height="88" rx="22" />
      <rect className="ft-robot-frame" x="12" y="16" width="72" height="59" rx="17" />
      <rect className="ft-robot-screen" x="20" y="25" width="56" height="40" rx="13" />
      <g className="ft-robot-eyes">
        <g className="ft-robot-eye" transform="translate(36 42)">
          <g className="ft-robot-eye-blink">
            <circle className="ft-eye-dot" r="4" />
            <path className="ft-eye-arc" d="M-6 1 Q1 -9 8 1" />
            <path className="ft-eye-flat" d="M-6 0h12" />
            <circle className="ft-eye-ring" r="6" />
            <path className="ft-eye-x" d="m-4-4 8 8m0-8-8 8" />
          </g>
        </g>
        <g className="ft-robot-eye" transform="translate(60 42)">
          <g className="ft-robot-eye-blink">
            <circle className="ft-eye-dot" r="4" />
            <path className="ft-eye-arc" d="M-6 1 Q1 -9 8 1" />
            <path className="ft-eye-flat" d="M-6 0h12" />
            <circle className="ft-eye-ring" r="6" />
            <path className="ft-eye-x" d="m-4-4 8 8m0-8-8 8" />
          </g>
        </g>
      </g>
      <g className="ft-robot-thinking"><circle cx="38" cy="56" r="2"/><circle cx="48" cy="56" r="2"/><circle cx="58" cy="56" r="2"/></g>
      <path className="ft-robot-check" d="m40 82 6 6 12-13" />
      <path className="ft-robot-scan" d="M23 27v36" />
      <path className="ft-robot-mouth" d="M40 56h16" />
      <path className="ft-robot-smile" d="M38 54 Q48 65 58 54" />
      <g className="ft-robot-sparkles"><path d="M48 9v8m-4-4h8M79 28v6m-3-3h6M17 29v6m-3-3h6" /></g>
    </svg>
  );
}
