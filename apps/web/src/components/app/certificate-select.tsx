import type { Certificate } from "@tax-tracker/shared/contracts/certificate";
import { SELECT_CLASS } from "@/components/app/entry-fields";
import { Label } from "@/components/ui/label";

export function CertificateSelect({
  id,
  certificates,
  value,
  disabled,
  onChange,
}: {
  id: string;
  certificates: readonly Certificate[];
  value: string;
  disabled?: boolean;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex max-w-md flex-col gap-2">
      <Label htmlFor={id}>Zertifikat</Label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={SELECT_CLASS}
      >
        {certificates.map((certificate) => (
          <option key={certificate.id} value={certificate.id}>
            {certificate.test ? `${certificate.label} (Test)` : certificate.label}
          </option>
        ))}
      </select>
    </div>
  );
}
