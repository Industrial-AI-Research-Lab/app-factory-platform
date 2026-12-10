import { useState } from 'react'
import ConfirmDialog from '../src/components/ConfirmDialog'
import { Button, Checkbox, Field, Input, Menu, Select, Sheet, Textarea } from '../src/components/ui'

export default function Harness({ calls }) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  return (
    <div className="flex flex-col items-start gap-4 p-8">
      <Button id="open-confirm" variant="danger" onClick={() => setConfirmOpen(true)}>
        Delete user
      </Button>
      <Button id="open-sheet" onClick={() => setSheetOpen(true)}>
        New user
      </Button>
      <Menu
        trigger={
          <Button id="open-menu" variant="secondary">
            Stop
          </Button>
        }
        items={[{ label: 'Stop the run', onSelect: () => setConfirmOpen(true) }]}
      />
      <Button id="outside" variant="ghost">
        Outside
      </Button>
      <input id="plain-checkbox" type="checkbox" defaultChecked aria-label="Plain checkbox" />
      <Checkbox id="shared-checkbox" label="Enabled" description="Disabled users cannot sign in." defaultChecked />
      <ConfirmDialog
        open={confirmOpen}
        title="Delete user?"
        message="They lose access at once."
        confirmLabel="Delete"
        onConfirm={() => {
          calls.confirm += 1
          setConfirmOpen(false)
        }}
        onClose={() => {
          calls.close += 1
          setConfirmOpen(false)
        }}
      />
      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="New user"
        description="They get an email with a link to set a password."
        onSubmit={(event) => {
          calls.submitted.push(new FormData(event.currentTarget).get('email'))
          setSheetOpen(false)
        }}
        actions={
          <>
            <Button variant="secondary" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Email">
            <Input name="email" type="email" placeholder="name@example.com" />
          </Field>
          <Field label="Username" error="Enter a username.">
            <Input name="username" />
          </Field>
          <Field label="Organization">
            <Input disabled value="Example" readOnly />
          </Field>
          <Field label="Role" error="Select a role.">
            <Select><option>Member</option></Select>
          </Field>
          <Field label="Note" error="Enter a note.">
            <Textarea placeholder="Optional context" />
          </Field>
          <Checkbox name="enabled" label="Enabled" defaultChecked />
        </div>
      </Sheet>
    </div>
  )
}
