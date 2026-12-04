import { SchoolLogo } from "@/components/school-logo";

export default function AuthLayout({ children }: LayoutProps<"/auth">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-muted/40 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <SchoolLogo size={128} priority className="shadow-md ring-1 ring-black/5" />
        </div>
        {children}
      </div>
    </main>
  );
}
