"use client";
import { useState } from "react";
import { Rotate3D } from "lucide-react";
import { AgentMark } from "../agent-mark";
import { sites } from "./examples";
import "./badge.css";

function Rosette() {
  return (
    <svg className="engraving" viewBox="0 0 256 256" aria-hidden="true">
      <defs>
        <linearGradient id="foil" gradientTransform="rotate(46 .5 .5)">
          <stop stopColor="#efffe1" />
          <stop offset=".22" stopColor="#adfff3" />
          <stop offset=".4" stopColor="#b0baff" />
          <stop offset=".58" stopColor="#f7c9ff" />
          <stop offset=".76" stopColor="#fbefdc" />
          <stop offset="1" stopColor="#a6f7ed" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#foil)" strokeWidth="1.15">
        {Array.from({ length: 78 }, (_, i) => (
          <ellipse
            key={i}
            cx={(128 + 34 * Math.cos((i * Math.PI) / 13)).toFixed(3)}
            cy="128"
            rx="91"
            ry="42"
            transform={`rotate(${(360 * i) / 78} 128 128)`}
          />
        ))}
      </g>
    </svg>
  );
}

export function IdentityBadge() {
  const [back, turn] = useState(false);
  return (
    <div className="art">
      <div className="lanyard">
        <div className="ribbon" aria-hidden="true">
          <AgentMark />
          <AgentMark />
        </div>
        <div
          className="badge"
          data-back={back}
          aria-live="polite"
          aria-atomic="true"
        >
          <span className="face front" aria-hidden={back}>
            <span className="issuer">
              <AgentMark />
              Agent
            </span>
            <Rosette />
            <span className="name">Atlas</span>
            <span className="role">AI agent</span>
            <span className="barcode" />
            <span className="serial">AG · 0001</span>
            <span className="seal">
              <AgentMark />
            </span>
          </span>
          <span className="face back" aria-hidden={!back}>
            <span className="issuer">
              <AgentMark />
              Agent
            </span>
            <span className="idlist">
              {sites.map((site) => (
                <span key={site.name}>
                  {site.name}
                  <code>{site.id}</code>
                </span>
              ))}
            </span>
            <span className="serial">Site-specific IDs · Example</span>
          </span>
        </div>
        <div className="clasp" aria-hidden="true" />
      </div>
      <button className="flip-note" type="button" onClick={() => turn(!back)}>
        <Rotate3D aria-hidden="true" size={16} />
        {back ? "Show Atlas identity" : "Show Atlas website IDs"}
      </button>
    </div>
  );
}
