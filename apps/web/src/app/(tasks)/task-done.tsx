import { CircleCheck } from "lucide-react";
import { Surface, SurfaceTitle } from "@/components/app/screen";

export function TaskDone() {
  return (
    <Surface role="status" className="space-y-2">
      <SurfaceTitle className="flex items-center gap-2 text-success">
        <CircleCheck className="size-5" aria-hidden="true" />
        Fertig
      </SurfaceTitle>
      <p>Du kannst dieses Fenster schließen und im Chat weitermachen.</p>
    </Surface>
  );
}
