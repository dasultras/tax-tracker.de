import { DetailedHTMLProps, InputHTMLAttributes } from "react";
import { SlCamera, SlCloudUpload } from "react-icons/sl";

interface FileInputProps extends DetailedHTMLProps<InputHTMLAttributes<HTMLInputElement>, HTMLInputElement> {}

function DefaultFileInput({ className, children, ...props }: FileInputProps) {
  return (
    <div className={`flex items-center justify-center ${className}`}>
      <label className="flex cursor-pointer flex-col items-center rounded-lg border border-blue-500 bg-white px-4 py-2 uppercase tracking-wide text-blue-500 shadow-lg hover:bg-blue-500 hover:text-white">
        {children}
        <input type="file" className="hidden" {...props} />
      </label>
    </div>
  );
}

export function FileInput() {
  return (
    <DefaultFileInput>
      <p className="mt-2 text-base leading-normal">Select a file</p>
      <SlCloudUpload />
    </DefaultFileInput>
  );
}

export function ImageInput() {
  return (
    <DefaultFileInput>
      <p className="mt-2 text-base leading-normal">Take a Photo</p>
      <SlCamera />
    </DefaultFileInput>
  );
}
