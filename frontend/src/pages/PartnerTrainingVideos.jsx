import React from "react";
import { useEffect, useState } from "react";
import { getPartnerResources } from "../api/partnerCenter.js";

const PartnerTrainingVideos = () => {
  const [videos, setVideos] = useState([]);
  const [resources, setResources] = useState([]);
  const [unavailable, setUnavailable] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([getPartnerResources("training_video"), getPartnerResources("resource")])
      .then(([videoData, resourceData]) => {
        setVideos(videoData.resources || []);
        setResources(resourceData.resources || []);
      })
      .catch((loadError) => setError(loadError.message || "Unable to load partner training resources."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="space-y-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-emerald-300">Partner learning</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">Training Videos</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Watch Super Admin-approved product training in the portal or open the original video on YouTube. Videos do not autoplay.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">{error}</p>}
      {loading ? <p role="status" className="rounded-2xl border border-white/10 bg-slate-900 p-6 text-sm text-slate-400">Loading training materials...</p> : error ? null : videos.length === 0 && resources.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-slate-900 p-8 text-sm text-slate-400">No approved training materials have been published yet. Please check back later.</div>
      ) : (
        <>
          {videos.length > 0 && <div className="grid gap-6 lg:grid-cols-2">
            {videos.map((video) => {
              const videoId = video.youtubeVideoId;
              const youtubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
              return <article key={video._id} className="overflow-hidden rounded-3xl border border-white/10 bg-slate-900">
                {unavailable[video._id] ? (
                  <div className="flex aspect-video flex-col items-center justify-center bg-slate-950 p-6 text-center">
                    <p className="font-semibold text-white">The embedded video is unavailable.</p>
                    <p className="mt-2 text-sm text-slate-400">It may have been removed or restricted by its owner. You can try opening the source directly.</p>
                  </div>
                ) : <iframe
                  title={video.title}
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0`}
                  className="aspect-video w-full bg-slate-950"
                  loading="lazy"
                  allow="encrypted-media; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  onError={() => setUnavailable((current) => ({ ...current, [video._id]: true }))}
                />}
                <div className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold text-white">{video.title}</h2>
                    {video.category && <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">{video.category}</span>}
                  </div>
                  {video.summary && <p className="text-sm leading-6 text-slate-400">{video.summary}</p>}
                  <p className="text-xs text-slate-500">Updated {new Date(video.updatedAt || video.publishedAt).toLocaleDateString()}</p>
                  <a href={youtubeUrl} target="_blank" rel="noreferrer" className="inline-flex rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Watch on YouTube</a>
                </div>
              </article>;
            })}
          </div>}

          {resources.length > 0 && <section className="space-y-4">
            <h2 className="text-xl font-semibold text-white">Approved product and outreach resources</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {resources.map((resource) => <article key={resource._id} className="rounded-2xl border border-white/10 bg-slate-900 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="font-semibold text-white">{resource.title}</h3>{resource.category && <p className="mt-1 text-xs text-emerald-300">{resource.category}</p>}</div>
                  <p className="text-xs text-slate-500">Updated {new Date(resource.updatedAt || resource.publishedAt).toLocaleDateString()}</p>
                </div>
                {resource.summary && <p className="mt-3 text-sm text-slate-400">{resource.summary}</p>}
                <div className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-200">{resource.content}</div>
              </article>)}
            </div>
          </section>}
        </>
      )}
    </section>
  );
};

export default PartnerTrainingVideos;
