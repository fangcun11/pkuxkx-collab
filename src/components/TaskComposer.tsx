import { useState, type FormEvent } from 'react'
import { Modal } from './Modal'
import { useCollab } from '../lib/collab-context'
import { PRIORITIES, PRIORITY_LABELS, ROLES, ROLE_LABELS, type Role, type TaskPriority } from '../lib/types'

export function TaskComposer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createTask, busy } = useCollab()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [role, setRole] = useState<Role>('build-release')
  const [priority, setPriority] = useState<TaskPriority>('normal')
  const [branch, setBranch] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    await createTask({
      title: title.trim(),
      description: description.trim(),
      role,
      priority,
      branch: branch.trim(),
    })
    setTitle('')
    setDescription('')
    setBranch('')
    setRole('build-release')
    setPriority('normal')
    onClose()
  }

  return (
    <Modal open={open} title="新建任务" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>标题</span>
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="例如：门派争胜 4 小时轮转"
            required
          />
        </label>
        <label className="field">
          <span>说明</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="范围、验收标准、不要动的地方"
            rows={5}
          />
        </label>
        <div className="form__row">
          <label className="field">
            <span>角色</span>
            <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {ROLES.map((item) => (
                <option key={item} value={item}>{ROLE_LABELS[item]}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>优先级</span>
            <select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)}>
              {PRIORITIES.map((item) => (
                <option key={item} value={item}>{PRIORITY_LABELS[item]}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>分支（可选）</span>
          <input
            value={branch}
            onChange={(event) => setBranch(event.target.value)}
            placeholder="feat/xxx"
          />
        </label>
        <div className="modal__actions">
          <button className="button button--ghost" type="button" onClick={onClose}>取消</button>
          <button className="button button--primary" type="submit" disabled={busy || !title.trim()}>
            {busy ? '创建中…' : '创建任务'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
