<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta } from '../core/workspace'
import { controls, scenarios } from '../domain/controls'
import { effectiveItems } from '../domain/measure'
import { useWorkspace, workspace } from '../store'
import FieldInput from '../components/FieldInput.vue'
import ResultPanel from '../components/ResultPanel.vue'
import ScenarioPicker from '../components/ScenarioPicker.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const scenarioIndex = ref(0)
const values = ref({ ...scenarios[0].values })
const excluded = ref<string[]>([])
const error = ref('')
const run = computed(() => app.state.runs[0])
const items = computed(() => effectiveItems(app.state))
function choose(index: number) {
  scenarioIndex.value = index
  values.value = { ...scenarios[index].values }
  error.value = ''
}
function toggle(id: string) {
  excluded.value = excluded.value.includes(id) ? excluded.value.filter(value => value !== id) : [...excluded.value, id]
}
function submit() {
  const selected = items.value.filter(item => !excluded.value.includes(item.id)).map(item => item.id)
  error.value = workspace.run(values.value, scenarios[scenarioIndex.value].name, selected)
}
</script>

<template>
<main>
  <SectionHead :title="meta.modules[2]" hint="选择方案与输入记录，按合并后的摆位生成可以复核的结果。" />
  <div class="work-grid">
    <form class="panel" novalidate @submit.prevent="submit">
      <h2>演算方案</h2><ScenarioPicker :active="scenarioIndex" @choose="choose" />
      <div class="form-grid compact">
        <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="values[field.key] ?? ''"
          @change="values[field.key] = $event" />
      </div>
      <fieldset class="checklist"><legend>输入记录（已按底稿合并摆位，撤点不参与）</legend>
        <label v-for="item in items" :key="item.id"><input type="checkbox" :checked="!excluded.includes(item.id)" @change="toggle(item.id)" />{{ item.name }}<small v-if="Number(item.values.x) !== Number(app.state.items.find(row => row.id === item.id)?.values.x) || Number(item.values.depth) !== Number(app.state.items.find(row => row.id === item.id)?.values.depth)"> · 摆位已更新</small></label>
      </fieldset>
      <div class="actions"><AppButton primary type="submit" :disabled="app.state.role === 'reader'">{{ meta.action }}</AppButton>
        <RouterLink v-if="run" class="app-link" to="/handoff">转到{{ meta.modules[3] }}</RouterLink>
      </div>
      <p v-if="error" class="feedback" role="alert">{{ error }}</p>
    </form>
    <ResultPanel v-if="run" :result="run.result" />
    <section v-else class="panel"><h2>等待演算</h2><p>{{ meta.method }}</p></section>
  </div>
</main>
</template>
