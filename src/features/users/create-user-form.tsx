"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RiArrowLeftLine, RiFileCopyLine, RiUserAddLine } from "@remixicon/react";
import { Button, ButtonLink } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { Select, SelectItem } from "@/components/base/select/select";
import { toast } from "@/components/base/toast/toast";
import { PageHeader } from "@/components/layout/page-header";

export function CreateUserForm({
  roles,
  departments: _departments,
}: {
  roles: { id: string; name: string }[];
  departments: { id: string; name: string }[];
}) {
  void _departments;
  const router = useRouter();
  const [mode, setMode] = useState<"invite" | "direct">("invite");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [designation, setDesignation] = useState("");
  const [roleId, setRoleId] = useState(roles[roles.length - 1]?.id || "");
  const [password, setPassword] = useState("");
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          name,
          email,
          employeeId: null,
          phoneNumber: null,
          designation: designation || null,
          roleId,
          departmentId: null,
          ...(mode === "direct" ? { password } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create user.");

      if (mode === "invite" && data.invitation?.inviteUrl) {
        setInviteUrl(data.invitation.inviteUrl);
        toast.success("Invitation created", {
          description: `Invitation link prepared for ${email}.`,
        });
      } else {
        toast.success("User created", { description: `${name} is ready.` });
        router.push("/dashboard/users");
      }
    } catch (err) {
      toast.error("Error", { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Invite or create user"
        description="Provision an internal user account with role-based access control."
        actions={
          <ButtonLink
            variant="secondary"
            href="/dashboard/users"
            leadingIcon={RiArrowLeftLine}
          >
            Back to users
          </ButtonLink>
        }
      />

      <div className="max-w-2xl rounded-3xl border border-border-button-default bg-background-primary-default p-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <span className="text-body-medium text-text-primary">
            Provisioning method
          </span>
          <SegmentedControl
            aria-label="Provisioning method"
            selectedKeys={[mode]}
            onSelectionChange={(keys) => {
              const next = [...(keys as Set<string>)][0] as "invite" | "direct";
              if (next) setMode(next);
            }}
          >
            <SegmentedControlItem id="invite">Send invitation</SegmentedControlItem>
            <SegmentedControlItem id="direct">Set password now</SegmentedControlItem>
          </SegmentedControl>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Full name"
              value={name}
              onChange={setName}
              placeholder="Jane Doe"
              isRequired
            />
            <Input
              label="Corporate email"
              type="email"
              value={email}
              onChange={setEmail}
              placeholder="jane.doe@company.com"
              isRequired
            />
            <Input
              label="Designation"
              value={designation}
              onChange={setDesignation}
              placeholder="Financial Analyst"
            />
            <Select
              label="Role"
              selectedKey={roleId}
              onSelectionChange={(k) => k && setRoleId(String(k))}
              triggerClassName="w-full"
            >
              {roles.map((r) => (
                <SelectItem key={r.id} id={r.id} textValue={r.name}>
                  {r.name}
                </SelectItem>
              ))}
            </Select>
          </div>

          {mode === "direct" && (
            <Input
              label="Initial password"
              type="password"
              value={password}
              onChange={setPassword}
              hint="Minimum 10 characters with uppercase, lowercase, number, and symbol."
              isRequired
            />
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="submit"
              disabled={submitting}
              leadingIcon={RiUserAddLine}
            >
              {submitting
                ? "Provisioning..."
                : mode === "invite"
                  ? "Send invitation"
                  : "Create account"}
            </Button>
          </div>
        </form>

        {inviteUrl && (
          <div className="mt-6 flex flex-col gap-2 rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
            <p className="text-body-2-medium text-text-primary">
              Invitation link ready (also dispatched via SMTP if configured):
            </p>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-caption-1-regular text-text-secondary">
                {inviteUrl}
              </span>
              <Button
                variant="secondary"
                size="xs"
                leadingIcon={RiFileCopyLine}
                onClick={() => {
                  void navigator.clipboard.writeText(inviteUrl);
                  toast.success("Invitation link copied");
                }}
              >
                Copy
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
