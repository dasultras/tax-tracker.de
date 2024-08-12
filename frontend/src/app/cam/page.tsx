"use client";

import { FileInput, ImageInput } from "@/components/input/FileInput";
import { useState } from "react";

export default function Cam() {
  const [source, setSource] = useState<string | undefined>();

  function handleCapture(target: HTMLInputElement) {
    if (target.files) {
      if (target.files.length !== 0) {
        const file = target.files[0];
        const newUrl = URL.createObjectURL(file);
        setSource(newUrl);
      }
    }
  }

  return (
    <div>
      <h1>Capture your image</h1>
      {source && <img src={source} alt={"snap"}></img>}

      <FileInput accept="image/*,application/pdf" onChange={(e) => handleCapture(e.target)} />

      <ImageInput capture="environment" onChange={(e) => handleCapture(e.target)} />
    </div>
  );
}
