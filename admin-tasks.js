/* Personal tasks. The owner workspace mounts these controls after sign-in. */
(() => {
  'use strict';
  const key = 'pineapple.admin.owner.tasks.v1';
  const levels = ['High', 'Normal', 'Low'];
  const limit = 1000;
  const encode = tasks => JSON.stringify({ format: key, tasks });
  function decode(raw) {
    const data = JSON.parse(raw);
    if (data?.format !== key || !Array.isArray(data.tasks) || data.tasks.length > limit) {
      throw new Error('Invalid backup');
    }
    const seen = new Set();
    return data.tasks.map(({id, title, priority, done}) => {
      if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(id) || seen.has(id) ||
          typeof title !== 'string' || !title.trim() || title.length > 180 ||
          !levels.includes(priority) || typeof done !== 'boolean') {
        throw new Error('Invalid task');
      }
      seen.add(id);
      return {id, title: title.trim(), priority, done};
    });
  }

  function mount(root, onCount = () => {}) {
    if (root.classList.contains('pa-tasks')) return;
    root.classList.add('pa-tasks');
    root.innerHTML = `
      <form autocomplete="off">
        <input type="text" aria-label="Task" placeholder="Add a task…" maxlength="180" required>
        <select aria-label="Priority">
          <option>High</option><option selected>Normal</option><option>Low</option>
        </select>
        <button class="primary" type="submit">Add</button>
        <button class="secondary" type="button" hidden>Cancel</button>
      </form>
      <small class="pa-storage">Saved in this browser only. Back up your tasks in Maintenance.</small>
      <div role="status" class="pa-feedback"></div>
      <ul aria-label="Open tasks"></ul>
      <details hidden><summary></summary><ul aria-label="Completed tasks"></ul></details>`;
    const form = root.querySelector('form');
    const [input, priority, submit, cancel] = form.elements;
    const [open, completed] = root.querySelectorAll('ul');
    const archive = root.querySelector('details');
    const status = root.querySelector('[role=status]');
    const note = root.querySelector('.pa-storage');
    let tasks = [], raw, temporary = false, editing = null, draft;
    function warn(message) {
      temporary = true;
      note.classList.add('pa-warning');
      note.textContent = message + ' Changes last until you leave this page. Download a backup in Maintenance.';
    }
    try {
      raw = localStorage.getItem(key);
      if (raw !== null) tasks = decode(raw);
    } catch {
      warn('Saved tasks could not be read.');
    }

    function finishEdit() {
      if (editing) [input.value, priority.value] = draft;
      else form.reset();
      editing = null;
      cancel.hidden = true;
      submit.textContent = 'Add';
      input.setCustomValidity('');
      input.focus();
    }
    function edit(task) {
      if (editing && task.id !== editing.id && !confirm('Discard the current edit?')) return;
      if (!editing) draft = [input.value, priority.value];
      editing = task;
      input.value = task.title;
      input.setCustomValidity('');
      priority.value = task.priority;
      submit.textContent = 'Save';
      cancel.hidden = false;
      status.textContent = '';
      input.focus();
      input.select();
    }
    function render() {
      open.replaceChildren();
      completed.replaceChildren();
      const sorted = tasks.slice().sort((a,b) => levels.indexOf(a.priority) - levels.indexOf(b.priority));
      for (const task of sorted) {
        const row = document.createElement('li');
        row.innerHTML = `<label><input type="checkbox"><span></span></label>
          <span class="pa-priority"></span>
          <button type="button" class="secondary">Edit</button>
          <button type="button" class="pa-remove">Delete</button>`;
        const toggle = row.querySelector('input');
        toggle.checked = task.done;
        row.querySelector('label span').textContent = task.title;
        row.querySelector('.pa-priority').textContent = task.priority;
        row.dataset.priority = task.priority;
        const [change, remove] = row.querySelectorAll('button');
        change.setAttribute('aria-label', 'Edit ' + task.title);
        remove.setAttribute('aria-label', 'Delete ' + task.title);
        change.onclick = () => edit(task);
        toggle.onchange = () => {
          const previous = row.parentNode;
          const position = Array.from(previous.children).indexOf(row);
          const next = tasks.map(t => t.id === task.id ? {...t, done: toggle.checked} : t);
          if (save(next, task.done ? 'Task reopened.' : 'Task completed.')) {
            const nearby = previous.children[position] || previous.lastElementChild;
            (nearby?.querySelector('input') || input).focus();
          }
        };
        remove.onclick = () => {
          if (!confirm('Delete “' + task.title + '”?')) return;
          if (save(tasks.filter(t => t.id !== task.id), 'Task deleted.')) {
            if (editing?.id === task.id) finishEdit();
            input.focus();
          }
        };
        (task.done ? completed : open).append(row);
      }
      archive.hidden = completed.childElementCount === 0;
      archive.querySelector('summary').textContent = 'Completed (' + completed.childElementCount + ')';
      onCount(open.childElementCount);
    }

    function save(next, message) {
      if (next.length > limit) {
        status.textContent = 'Task list full. Back up your tasks and clear completed items first.';
        return false;
      }
      if (!temporary) {
        try {
          const current = localStorage.getItem(key);
          if (current !== raw) {
            tasks = current === null ? [] : decode(current);
            raw = current;
            render();
            status.textContent = 'Another tab changed this list. Check the latest tasks and try again.';
            return false;
          }
          const json = encode(next);
          localStorage.setItem(key, json);
          raw = json;
        } catch {
          warn('Browser storage is unavailable.');
        }
      }
      tasks = next;
      render();
      status.textContent = message;
      return true;
    }

    cancel.onclick = finishEdit;
    input.oninput = () => input.setCustomValidity('');
    form.onkeydown = e => { if (editing && e.key === 'Escape') finishEdit(); };
    form.onsubmit = e => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) {
        input.setCustomValidity('Enter a task.');
        input.reportValidity();
        return;
      }
      const fields = {title, priority: priority.value};
      if (editing) {
        const latest = tasks.find(t => t.id === editing.id);
        if (!latest || latest.title !== editing.title || latest.priority !== editing.priority) {
          status.textContent = 'This task changed in another tab. Cancel the edit and check the latest list.';
          return;
        }
        if (save(tasks.map(t => t === latest ? {...t, ...fields} : t), 'Task updated.')) finishEdit();
      } else {
        const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
        if (save([...tasks, {id, ...fields, done: false}], 'Task added.')) finishEdit();
      }
    };
    window.addEventListener('storage', event => {
      if (temporary || (event.key !== key && event.key !== null)) return;
      try {
        const current = localStorage.getItem(key);
        if (current === raw) return;
        tasks = current === null ? [] : decode(current);
        raw = current;
        render();
        status.textContent = 'List updated in another tab.';
      } catch {
        warn('Saved tasks could not be read.');
      }
    });
    render();

    // The public guide never reads or writes owner tasks. Only this signed-in
    // owner mount receives a note, once, in the tab where the owner sent it.
    function receiveReviewNote() {
      const url = new URL(location.href);
      const ref = url.searchParams.get('reviewTask');
      if (!ref || url.searchParams.get('workspace') !== 'Admin' || url.hash !== '#admin-tasks') return;
      const handoff = 'pineapple.websiteGuide.task.v1';
      const names = {games:'Games', creative:'Creative', schedule:'Schedule & Bot', community:'Community', admin:'Admin'};
      const link = document.createElement('a');
      link.href = 'website-guide.html#walkthrough';
      link.textContent = 'Back to walkthrough';
      status.after(link);
      try {
        url.searchParams.delete('reviewTask');
        history.replaceState(history.state, '', url);
        const data = JSON.parse(sessionStorage.getItem(handoff));
        if (!data || data.id !== ref || typeof data.section !== 'string' || !Object.hasOwn(names, data.section) ||
            typeof data.note !== 'string' || !data.note.trim() || !Number.isSafeInteger(data.created) ||
            data.created > Date.now() || Date.now() - data.created > 15 * 60 * 1000) {
          status.textContent = 'That request has expired. Open your walkthrough to add the note again.';
          return;
        }
        sessionStorage.removeItem(handoff);
        link.href = 'website-guide.html#review-' + data.section;
        const title = names[data.section] + ' — ' + data.note.trim().replace(/\s+/g, ' ');
        if (title.length > 180) {
          status.textContent = 'Shorten the note in your walkthrough before adding it.';
          return;
        }
        if (temporary) {
          status.textContent = 'Could not save the task. Your note is still in the walkthrough.';
          return;
        }
        if (tasks.some(t => !t.done && t.title.toLowerCase() === title.toLowerCase())) {
          status.textContent = 'This note is already on your To-Do List.';
          return;
        }
        const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
        save([...tasks, {id, title, priority:'Normal', done:false}], 'Walkthrough note added to your To-Do List.');
        if (temporary) status.textContent = 'Task added for this page only. Your note remains in the walkthrough.';
      } catch {
        status.textContent = 'Could not add that task. Open your walkthrough and try again.';
      }
    }
    receiveReviewNote();

    installBackup = area => {
      area.classList.add('pa-task-backup');
      area.innerHTML = `
        <strong>Personal task backup</strong>
        <small>Includes open and completed tasks only. Restoring adds missing tasks and keeps your current versions.</small>
        <div><button type="button" class="secondary">Download tasks</button>
          <button type="button" class="secondary">Restore tasks</button>
          <input hidden type="file" accept=".json,application/json" aria-label="Task backup"></div>
        <div role="status" class="pa-feedback"></div>`;
      const [download, restore] = area.querySelectorAll('button');
      const upload = area.querySelector('input');
      const result = area.querySelector('[role=status]');
      download.onclick = () => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([encode(tasks)], {type: 'application/json'}));
        link.download = 'Pineapple-tasks-' + new Date().toISOString().slice(0,10) + '.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      };
      restore.onclick = () => upload.click();
      upload.onchange = async () => {
        const file = upload.files[0];
        if (!file) return;
        upload.value = '';
        try {
          if (file.size > 2 * 1024 * 1024) throw new Error('Too large');
          const entries = decode(await file.text());
          const existing = new Set(tasks.map(t => t.id));
          const added = entries.filter(t => !existing.has(t.id));
          if (!added.length) {
            result.textContent = 'No new tasks in this backup.';
            return;
          }
          const label = added.length === 1 ? '1 task' : added.length + ' tasks';
          if (!confirm('Add ' + label + ' to your list? Existing tasks will be kept.')) return;
          save([...tasks, ...added], 'Restored ' + label + '.');
          result.textContent = status.textContent + (temporary ? ' ' + note.textContent : '');
        } catch {
          result.textContent = 'Choose a valid Pineapple task backup (.json, up to 2 MB).';
        }
      };
    };
  }

  let installBackup;
  window.PineAdminTasks = Object.freeze({mount, backup: root => installBackup?.(root)});
})();
