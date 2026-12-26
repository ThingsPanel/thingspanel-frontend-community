<script setup lang="ts">
import Page from '@tp/device-foundation/group-management/GroupManagement.vue'
import { provideGroupManagement } from '@tp/device-foundation/group-management/context'
import { groupManagementHost } from './host'
provideGroupManagement(groupManagementHost)
</script>
<template><Page /></template>
