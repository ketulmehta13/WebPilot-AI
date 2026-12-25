import { TaskComposer } from "@/components/tasks/composer";

export const metadata = { title: "New task" };

export default function Page() {
  return (
    <>
      <div aria-hidden="true" className="hero-glow absolute inset-0 -z-10" />
      <div className="stagger mx-auto max-w-3xl pt-[8vh]">
        <header className="mb-8 text-center">
          <h1 className="text-[32px] leading-tight font-semibold">What should be done?</h1>
          <p className="mt-2 text-muted-foreground">Describe the result you want, and the site to use if you have one in mind.</p>
        </header>
        <TaskComposer />
      </div>
    </>
  );
}
