"use client";

import { Eye, EyeOff, Lock } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function IconInput({ icon: Icon, className, children, ...props }) {
  return (
    <div className="relative">
      <Icon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input className={cn("h-11 pl-9.5", className)} {...props} />
      {children}
    </div>
  );
}

export function PasswordInput(props) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <IconInput icon={Lock} {...props} type={visible ? "text" : "password"} className="pr-11">
      <button type="button" aria-label={visible ? "Hide characters" : "Show characters"} onClick={() => setVisible(!visible)}
        className="absolute top-1/2 right-1 grid size-9 pointer-coarse:right-0 pointer-coarse:size-11 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground">
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </IconInput>
  );
}
